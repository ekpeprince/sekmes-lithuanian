import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore, getAdminMessaging } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const maxDuration = 60;

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const THREE_AND_HALF_DAYS_MS = 84 * 60 * 60 * 1000; // Ensures max 2/week per user

function getDateInTimezone(date: Date, timeZone?: string): string {
  try {
    if (timeZone && typeof timeZone === 'string') {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    }
  } catch {
    // Fall back to UTC date string if timezone is invalid
  }
  return date.toISOString().slice(0, 10);
}

function toMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization') || '';

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminDb = getAdminFirestore();
  const adminMessaging = getAdminMessaging();
  if (!adminDb || !adminMessaging) {
    return NextResponse.json(
      { error: 'Firebase Admin is not configured.' },
      { status: 500 }
    );
  }

  const now = new Date();
  const nowMs = now.getTime();
  const dayOfWeekUtc = now.getUTCDay(); // 0=Sun, 3=Wed
  const isWeeklyAlertDay = dayOfWeekUtc === 3 || dayOfWeekUtc === 0;

  let dailySent = 0;
  let weeklySent = 0;
  let tokensPruned = 0;

  try {
    const usersSnap = await adminDb.collection('users').get();

    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data();
      const rawTokens = data.fcmTokens;
      const tokens: string[] = Array.isArray(rawTokens)
        ? rawTokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [];

      if (tokens.length === 0) continue;

      const userTz = typeof data.timezone === 'string' ? data.timezone : undefined;
      const todayStr = getDateInTimezone(now, userTz);
      const lastActiveDate =
        typeof data.lastActiveDate === 'string' ? data.lastActiveDate.trim() : '';
      const lastNotifiedAt =
        data.lastNotifiedAt && typeof data.lastNotifiedAt === 'object'
          ? (data.lastNotifiedAt as Record<string, unknown>)
          : {};

      const lastDailyMs = toMillis(lastNotifiedAt.daily);
      const lastWeeklyMs = toMillis(lastNotifiedAt.weekly);

      const canSendDaily =
        lastActiveDate !== todayStr &&
        (lastDailyMs === null || nowMs - lastDailyMs >= ONE_DAY_MS);

      const canSendWeekly =
        isWeeklyAlertDay &&
        (lastWeeklyMs === null || nowMs - lastWeeklyMs >= THREE_AND_HALF_DAYS_MS);

      const invalidTokens = new Set<string>();
      const updates: Record<string, unknown> = {};

      // Trigger A: Daily lesson & streak reminder (max 1/day)
      if (canSendDaily) {
        const streak = typeof data.streak === 'number' ? data.streak : 0;
        const body =
          streak > 0
            ? `Keep your ${streak}-day Lithuanian streak alive with a quick 3-minute lesson.`
            : 'Take 3 minutes today to practice your Lithuanian lesson on LabasApp.';

        const res = await adminMessaging.sendEachForMulticast({
          tokens,
          notification: {
            title: 'Labas! Time for your daily Lithuanian lesson',
            body,
          },
          data: {
            url: '/learn',
            type: 'daily_reminder',
          },
        });

        res.responses.forEach((r, idx) => {
          if (!r.success && r.error?.code && INVALID_FCM_ERROR_CODES.has(r.error.code)) {
            invalidTokens.add(tokens[idx]);
          }
        });

        if (res.successCount > 0) {
          dailySent += 1;
          updates['lastNotifiedAt.daily'] = nowMs;
        }
      }

      // Trigger B: Weekly challenge / league progress alert (max 2/week)
      const activeTokens = tokens.filter((t) => !invalidTokens.has(t));
      if (canSendWeekly && activeTokens.length > 0) {
        const league = typeof data.league === 'string' ? data.league : 'Iron League';
        const res = await adminMessaging.sendEachForMulticast({
          tokens: activeTokens,
          notification: {
            title: 'Weekly League Update',
            body: `Check your standing in ${league} and finish this week strong!`,
          },
          data: {
            url: '/league',
            type: 'weekly_progress',
          },
        });

        res.responses.forEach((r, idx) => {
          if (!r.success && r.error?.code && INVALID_FCM_ERROR_CODES.has(r.error.code)) {
            invalidTokens.add(activeTokens[idx]);
          }
        });

        if (res.successCount > 0) {
          weeklySent += 1;
          updates['lastNotifiedAt.weekly'] = nowMs;
        }
      }

      if (invalidTokens.size > 0) {
        const toRemove = Array.from(invalidTokens);
        tokensPruned += toRemove.length;
        updates.fcmTokens = FieldValue.arrayRemove(...toRemove);
      }

      if (Object.keys(updates).length > 0) {
        await userDoc.ref.update(updates).catch(() => {});
      }
    }

    await adminDb
      .collection('system_config')
      .doc('last_push_cron_stats')
      .set(
        {
          dailySent,
          weeklySent,
          tokensPruned,
          ranAtMs: nowMs,
        },
        { merge: true }
      )
      .catch(() => {});

    return NextResponse.json({
      ok: true,
      dailySent,
      weeklySent,
      tokensPruned,
    });
  } catch (error) {
    console.error('[CRON_NOTIFICATIONS_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to process scheduled notifications.' },
      { status: 500 }
    );
  }
}
