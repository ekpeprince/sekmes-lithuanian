import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore, getAdminMessaging } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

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

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!idToken) {
      return NextResponse.json(
        { error: 'Unauthorized: missing Firebase ID token.' },
        { status: 401 }
      );
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminFirestore();
    const adminMessaging = getAdminMessaging();

    if (!adminAuth || !adminDb || !adminMessaging) {
      return NextResponse.json(
        { error: 'Notification service unavailable.' },
        { status: 503 }
      );
    }

    let callerUid: string;
    let callerName = 'Another learner';
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      callerUid = decoded.uid;
      if (typeof decoded.name === 'string' && decoded.name.trim()) {
        callerName = decoded.name.trim().slice(0, 40);
      }
    } catch {
      return NextResponse.json(
        { error: 'Unauthorized: invalid Firebase ID token.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const overtakenUid =
      typeof body?.overtakenUid === 'string' ? body.overtakenUid.trim() : '';
    const tier =
      typeof body?.tier === 'string' && body.tier.trim()
        ? body.tier.trim().slice(0, 40)
        : 'your league';

    if (!overtakenUid) {
      return NextResponse.json(
        { error: 'Missing overtakenUid.' },
        { status: 400 }
      );
    }

    if (overtakenUid === callerUid) {
      return NextResponse.json(
        { error: 'Cannot send overtake notification to yourself.' },
        { status: 400 }
      );
    }

    const targetRef = adminDb.collection('users').doc(overtakenUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      return NextResponse.json({ sent: false, reason: 'user_not_found' });
    }

    const targetData = targetSnap.data() || {};
    const rawTokens = targetData.fcmTokens;
    const tokens: string[] = Array.isArray(rawTokens)
      ? rawTokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];

    if (tokens.length === 0) {
      return NextResponse.json({ sent: false, reason: 'no_tokens' });
    }

    const nowMs = Date.now();
    const lastNotifiedAt =
      targetData.lastNotifiedAt && typeof targetData.lastNotifiedAt === 'object'
        ? (targetData.lastNotifiedAt as Record<string, unknown>)
        : {};
    const lastOvertakeMs = toMillis(lastNotifiedAt.overtake);

    if (lastOvertakeMs !== null && nowMs - lastOvertakeMs < ONE_DAY_MS) {
      return NextResponse.json({ sent: false, reason: 'rate_limited' });
    }

    const response = await adminMessaging.sendEachForMulticast({
      tokens,
      notification: {
        title: 'Someone just passed you in the league!',
        body: `${callerName} overtook your spot in ${tier}. Complete a lesson to reclaim your rank!`,
      },
      data: {
        url: '/league',
        type: 'league_overtake',
        tier,
      },
    });

    const invalidTokens: string[] = [];
    response.responses.forEach((res, idx) => {
      if (!res.success && res.error?.code && INVALID_FCM_ERROR_CODES.has(res.error.code)) {
        invalidTokens.push(tokens[idx]);
      }
    });

    const updates: Record<string, unknown> = {};
    if (response.successCount > 0) {
      updates['lastNotifiedAt.overtake'] = nowMs;
    }
    if (invalidTokens.length > 0) {
      updates.fcmTokens = FieldValue.arrayRemove(...invalidTokens);
    }

    if (Object.keys(updates).length > 0) {
      await targetRef.update(updates).catch(() => {});
    }

    return NextResponse.json({
      sent: response.successCount > 0,
      successCount: response.successCount,
      prunedCount: invalidTokens.length,
    });
  } catch (error) {
    console.error('[LEAGUE_OVERTAKE_NOTIFY_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to send overtake notification.' },
      { status: 500 }
    );
  }
}
