import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import {
  getAdminAuth,
  getAdminFirestore,
  getAdminMessaging,
} from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((e) => e.toLowerCase().trim())
    .filter(Boolean);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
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
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const adminDb = getAdminFirestore();
  const adminAuth = getAdminAuth();
  const adminMessaging = getAdminMessaging();

  if (!adminDb || !adminAuth) {
    return NextResponse.json(
      { error: 'Firebase Admin is not configured.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const adminEmails = getAdminEmails();
  if (adminEmails.length === 0) {
    return NextResponse.json(
      { error: 'ADMIN_EMAILS is not configured.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const now = new Date();
  const nowMs = now.getTime();
  const cutoffMs = nowMs - ONE_DAY_MS;
  const todayUtc = now.toISOString().slice(0, 10);
  const yesterdayUtc = new Date(cutoffMs).toISOString().slice(0, 10);

  try {
    // 1. User stats (Firestore profiles + Firebase Auth signups in last 24h)
    const [usersSnap, eventsSnap, pushCronDoc, winbackCronDoc] = await Promise.all([
      adminDb.collection('users').get(),
      adminDb
        .collection('user_events')
        .orderBy('timestamp', 'desc')
        .limit(500)
        .get(),
      adminDb
        .collection('system_config')
        .doc('last_push_cron_stats')
        .get()
        .catch(() => null),
      adminDb
        .collection('system_config')
        .doc('last_winback_cron_stats')
        .get()
        .catch(() => null),
    ]);

    const totalUsers = usersSnap.size;
    let activeLast24h = 0;
    for (const docSnap of usersSnap.docs) {
      const data = docSnap.data();
      const lastActiveDate = data.lastActiveDate || data.progress?.lastActiveDate;
      if (lastActiveDate === todayUtc || lastActiveDate === yesterdayUtc) {
        activeLast24h += 1;
      }
    }

    let newSignups24h = 0;
    let nextPageToken: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      const listed = await adminAuth.listUsers(1000, nextPageToken);
      for (const u of listed.users) {
        const createdMs = u.metadata.creationTime
          ? Date.parse(u.metadata.creationTime)
          : NaN;
        if (!Number.isNaN(createdMs) && createdMs >= cutoffMs) {
          newSignups24h += 1;
        }
      }
      if (!listed.pageToken) break;
      nextPageToken = listed.pageToken;
    }

    // 2 & 3. Lesson, Error & TTS Cache telemetry (last 24h)
    let lessonsCompleted = 0;
    let lessonsAbandoned = 0;
    let wrongAnswers = 0;
    let ttsCacheHits = 0;
    let ttsNetworkHits = 0;
    const weakTopics: Record<string, number> = {};

    for (const docSnap of eventsSnap.docs) {
      const d = docSnap.data();
      const evMs =
        toMillis(d.clientTimestamp) ?? toMillis(d.timestamp) ?? null;
      if (evMs !== null && evMs < cutoffMs) continue;

      const eventType = typeof d.eventType === 'string' ? d.eventType : '';
      const metadata =
        d.metadata && typeof d.metadata === 'object'
          ? (d.metadata as Record<string, unknown>)
          : {};

      if (eventType === 'LESSON_COMPLETE') {
        lessonsCompleted += 1;
      } else if (eventType === 'LESSON_ABANDON') {
        lessonsAbandoned += 1;
      } else if (
        eventType === 'EXERCISE_ANSWER' &&
        metadata.isCorrect === false
      ) {
        wrongAnswers += 1;
        const topic =
          typeof metadata.grammarTopic === 'string' &&
          metadata.grammarTopic.trim()
            ? metadata.grammarTopic.trim()
            : 'General';
        weakTopics[topic] = (weakTopics[topic] || 0) + 1;
      } else if (eventType === 'TTS_CACHE_METRIC') {
        ttsCacheHits +=
          (Number(metadata.memoryHits) || 0) +
          (Number(metadata.cacheApiHits) || 0) +
          (Number(metadata.dedupedHits) || 0);
        ttsNetworkHits += Number(metadata.networkHits) || 0;
      }
    }

    const ttsTotalPlays = ttsCacheHits + ttsNetworkHits;
    const ttsCacheRatePct =
      ttsTotalPlays > 0 ? Math.round((ttsCacheHits / ttsTotalPlays) * 100) : 100;

    const topWeakTopics = Object.entries(weakTopics)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic, count]) => ({ topic, count }));

    // 4. Push notification cron stats (latest run)
    const pushStatsData =
      pushCronDoc && pushCronDoc.exists ? pushCronDoc.data() || {} : {};
    const pushCronStats = {
      dailySent: Number(pushStatsData.dailySent) || 0,
      weeklySent: Number(pushStatsData.weeklySent) || 0,
      tokensPruned: Number(pushStatsData.tokensPruned) || 0,
      ranAtIso:
        typeof pushStatsData.ranAtMs === 'number'
          ? new Date(pushStatsData.ranAtMs).toISOString()
          : null,
    };

    // 5. Win-Back email cron stats (latest run)
    const hasWinbackRun = Boolean(winbackCronDoc && winbackCronDoc.exists);
    const winbackData = hasWinbackRun && winbackCronDoc ? winbackCronDoc.data() || {} : {};
    const winbackCronStats = {
      hasRun: hasWinbackRun,
      serverDateUtc:
        typeof winbackData.serverDateUtc === 'string'
          ? winbackData.serverDateUtc
          : typeof winbackData.ranAtMs === 'number'
          ? new Date(winbackData.ranAtMs).toISOString().slice(0, 10)
          : null,
      scanned: Number(winbackData.scanned) || 0,
      eligibleD3: Number(winbackData.eligibleD3) || 0,
      eligibleD7: Number(winbackData.eligibleD7) || 0,
      sent:
        typeof winbackData.sent === 'number'
          ? winbackData.sent
          : (Number(winbackData.sentD3) || 0) + (Number(winbackData.sentD7) || 0),
      sentD3: Number(winbackData.sentD3) || 0,
      sentD7: Number(winbackData.sentD7) || 0,
      failedCount: Number(winbackData.failedCount) || 0,
      skipped: {
        activeOrUnknown: Number(winbackData.skippedActiveOrUnknown) || 0,
        hasPush: Number(winbackData.skippedHasPush) || 0,
        noEmail: Number(winbackData.skippedNoEmail) || 0,
        disabled: Number(winbackData.skippedDisabled) || 0,
        optOut: Number(winbackData.skippedOptOut) || 0,
        alreadySent: Number(winbackData.skippedAlreadySent) || 0,
      },
      ranAtIso:
        typeof winbackData.ranAtMs === 'number'
          ? new Date(winbackData.ranAtMs).toISOString()
          : null,
    };

    const metrics = {
      dateUtc: todayUtc,
      totalUsers,
      activeLast24h,
      newSignups24h,
      lessonsCompleted,
      lessonsAbandoned,
      wrongAnswers,
      topWeakTopics,
      ttsCacheHits,
      ttsNetworkHits,
      ttsCacheRatePct,
      pushCronStats,
      winbackCronStats,
    };

    // Delivery A: Email via Resend REST API (if RESEND_API_KEY is configured)
    let emailSent = false;
    let emailSkippedReason: string | null = null;
    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    const resendFrom =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      'LabasApp Admin <onboarding@resend.dev>';

    if (resendApiKey) {
      const weakTopicsHtml =
        topWeakTopics.length > 0
          ? topWeakTopics
              .map(
                (t) =>
                  `<li><strong>${escapeHtml(t.topic)}</strong>: ${t.count} wrong</li>`
              )
              .join('')
          : '<li>None recorded in the last 24h</li>';

      const weakTopicsText =
        topWeakTopics.length > 0
          ? topWeakTopics.map((t) => `  - ${t.topic}: ${t.count}`).join('\n')
          : '  - None recorded in the last 24h';

      const winbackHtml = winbackCronStats.hasRun
        ? `
          <ul>
            <li><strong>Server Date (UTC):</strong> ${escapeHtml(winbackCronStats.serverDateUtc || '—')} (${winbackCronStats.scanned} scanned)</li>
            <li><strong>Eligible:</strong> ${winbackCronStats.eligibleD3} Day-3 | ${winbackCronStats.eligibleD7} Day-7</li>
            <li><strong>Sent:</strong> ${winbackCronStats.sent} (${winbackCronStats.sentD3} D3, ${winbackCronStats.sentD7} D7) | <strong>Failed:</strong> ${winbackCronStats.failedCount}</li>
            <li><strong>Skipped:</strong> ${winbackCronStats.skipped.activeOrUnknown} active/&lt;3d/no date, ${winbackCronStats.skipped.hasPush} has push, ${winbackCronStats.skipped.noEmail} no email, ${winbackCronStats.skipped.disabled} blocked, ${winbackCronStats.skipped.optOut} opted out, ${winbackCronStats.skipped.alreadySent} already sent</li>
          </ul>
        `
        : '<p style="color: #64748b; margin: 6px 0;">No win-back cron run recorded yet.</p>';

      const winbackText = winbackCronStats.hasRun
        ? [
            `- Server Date (UTC): ${winbackCronStats.serverDateUtc || '—'} (${winbackCronStats.scanned} scanned)`,
            `- Eligible: ${winbackCronStats.eligibleD3} Day-3 | ${winbackCronStats.eligibleD7} Day-7`,
            `- Sent: ${winbackCronStats.sent} (${winbackCronStats.sentD3} D3, ${winbackCronStats.sentD7} D7) | Failed: ${winbackCronStats.failedCount}`,
            `- Skipped: ${winbackCronStats.skipped.activeOrUnknown} active/<3d/no date, ${winbackCronStats.skipped.hasPush} has push, ${winbackCronStats.skipped.noEmail} no email, ${winbackCronStats.skipped.disabled} blocked, ${winbackCronStats.skipped.optOut} opted out, ${winbackCronStats.skipped.alreadySent} already sent`,
          ].join('\n')
        : '- No win-back cron run recorded yet.';

      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.5;">
          <h2 style="margin-bottom: 4px;">LabasApp Daily Admin Digest</h2>
          <p style="color: #64748b; margin-top: 0;">Summary for ${escapeHtml(todayUtc)} (last 24h)</p>

          <h3 style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">1. Users</h3>
          <ul>
            <li><strong>Total Users:</strong> ${totalUsers}</li>
            <li><strong>Active (24h):</strong> ${activeLast24h}</li>
            <li><strong>New Signups (24h):</strong> ${newSignups24h}</li>
          </ul>

          <h3 style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">2. Lessons &amp; Telemetry</h3>
          <ul>
            <li><strong>Lessons Completed:</strong> ${lessonsCompleted}</li>
            <li><strong>Lesson Drop-offs (Abandons):</strong> ${lessonsAbandoned}</li>
            <li><strong>Wrong Exercise Answers:</strong> ${wrongAnswers}</li>
          </ul>
          <p style="margin: 6px 0 4px;"><strong>Top Weak Topics:</strong></p>
          <ul>${weakTopicsHtml}</ul>

          <h3 style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">3. TTS Cache Efficiency</h3>
          <ul>
            <li><strong>Cache Hit Rate:</strong> ${ttsCacheRatePct}%</li>
            <li><strong>Cache Hits:</strong> ${ttsCacheHits} | <strong>Gemini Network Calls:</strong> ${ttsNetworkHits}</li>
          </ul>

          <h3 style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">4. Push Notification Cron (Last Run)</h3>
          <ul>
            <li><strong>Daily Reminders Sent:</strong> ${pushCronStats.dailySent}</li>
            <li><strong>Weekly Alerts Sent:</strong> ${pushCronStats.weeklySent}</li>
            <li><strong>Invalid Tokens Pruned:</strong> ${pushCronStats.tokensPruned}</li>
          </ul>

          <h3 style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">5. Win-Back Emails (Day-3 / Day-7)</h3>
          ${winbackHtml}

          <p style="margin-top: 20px;">
            <a href="https://www.labasapp.com/admin" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-weight: 600;">Open Admin Console</a>
          </p>
        </div>
      `;

      const text = [
        `LabasApp Daily Admin Digest (${todayUtc}, last 24h)`,
        '',
        '1. Users',
        `- Total Users: ${totalUsers}`,
        `- Active (24h): ${activeLast24h}`,
        `- New Signups (24h): ${newSignups24h}`,
        '',
        '2. Lessons & Telemetry',
        `- Lessons Completed: ${lessonsCompleted}`,
        `- Lesson Drop-offs: ${lessonsAbandoned}`,
        `- Wrong Answers: ${wrongAnswers}`,
        '- Top Weak Topics:',
        weakTopicsText,
        '',
        '3. TTS Cache Efficiency',
        `- Cache Hit Rate: ${ttsCacheRatePct}% (${ttsCacheHits} cache hits vs ${ttsNetworkHits} network calls)`,
        '',
        '4. Push Notification Cron (Last Run)',
        `- Daily Sent: ${pushCronStats.dailySent}`,
        `- Weekly Sent: ${pushCronStats.weeklySent}`,
        `- Tokens Pruned: ${pushCronStats.tokensPruned}`,
        '',
        '5. Win-Back Emails (Day-3 / Day-7)',
        winbackText,
        '',
        'Admin Console: https://www.labasapp.com/admin',
      ].join('\n');

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: adminEmails,
          subject: `LabasApp Daily Digest (${todayUtc}) — ${activeLast24h} active, ${newSignups24h} new`,
          html,
          text,
        }),
      });

      if (resendRes.ok) {
        emailSent = true;
      } else {
        emailSkippedReason = `Resend HTTP ${resendRes.status}`;
        console.error('[ADMIN_DIGEST_EMAIL_ERROR]:', emailSkippedReason);
      }
    } else {
      emailSkippedReason = 'RESEND_API_KEY not configured';
    }

    // Delivery B: Phone Push Notification via FCM to admin devices
    let pushSent = 0;
    if (adminMessaging) {
      const pushBody = `Active: ${activeLast24h} | New: ${newSignups24h} | Lessons: ${lessonsCompleted} ok / ${lessonsAbandoned} drop | TTS cache: ${ttsCacheRatePct}%`;

      for (const email of adminEmails) {
        try {
          const userRecord = await adminAuth.getUserByEmail(email);
          const userDocRef = adminDb.collection('users').doc(userRecord.uid);
          const userDocSnap = await userDocRef.get();
          const rawTokens = userDocSnap.exists ? userDocSnap.data()?.fcmTokens : [];
          const tokens: string[] = Array.isArray(rawTokens)
            ? rawTokens.filter(
                (t): t is string => typeof t === 'string' && t.trim().length > 0
              )
            : [];

          if (tokens.length === 0) continue;

          const res = await adminMessaging.sendEachForMulticast({
            tokens,
            notification: {
              title: `LabasApp Admin Digest (${todayUtc})`,
              body: pushBody,
            },
            data: {
              url: '/admin',
              type: 'admin_daily_digest',
            },
          });

          const invalidTokens: string[] = [];
          res.responses.forEach((r, idx) => {
            if (
              !r.success &&
              r.error?.code &&
              INVALID_FCM_ERROR_CODES.has(r.error.code)
            ) {
              invalidTokens.push(tokens[idx]);
            }
          });

          if (invalidTokens.length > 0) {
            await userDocRef
              .update({ fcmTokens: FieldValue.arrayRemove(...invalidTokens) })
              .catch(() => {});
          }

          if (res.successCount > 0) {
            pushSent += 1;
          }
        } catch {
          // Admin email may not have a registered FCM device yet; skip cleanly
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        emailSent,
        emailSkippedReason,
        pushSent,
        metrics,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error(
      '[ADMIN_DIGEST_CRON_ERROR]:',
      (error as Error)?.message || error
    );
    return NextResponse.json(
      { error: 'Failed to generate daily admin digest.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
