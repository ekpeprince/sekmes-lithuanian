import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getVapidKeys } from '@/lib/vapidKeys';
import { registerHostPush, notifyHostOfGuest } from '@/lib/pushStore';
import { getAdminAuth, getAdminFirestore, getAdminMessaging } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

const INVALID_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function sanitizeRoomId(id?: unknown): string {
  if (!id || typeof id !== 'string') return '';
  return id.trim().replace(/^#+/, '').toUpperCase();
}

// GET: Returns the server's VAPID public key for browser registration
export async function GET() {
  try {
    const keys = getVapidKeys();
    return NextResponse.json({
      vapidPublicKey: keys.publicKey,
    });
  } catch (error) {
    console.error('[NOTIFY_API_ERROR]: Failed to get VAPID keys:', error);
    return NextResponse.json({ error: 'Failed to retrieve push key' }, { status: 500 });
  }
}

// POST: Handles subscription saving and notification triggering
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, roomId, subscription, hostName, guestName, hostUid } = body;
    const cleanId = sanitizeRoomId(roomId);

    if (!cleanId) {
      return NextResponse.json({ error: 'Missing or invalid roomId' }, { status: 400 });
    }

    // ACTION 1: Register Host Push Subscription
    if (action === 'subscribe') {
      if (!subscription || !subscription.endpoint) {
        return NextResponse.json({ error: 'Invalid push subscription payload' }, { status: 400 });
      }

      registerHostPush(cleanId, subscription, hostName || 'Host');

      return NextResponse.json({
        success: true,
        message: `Push subscription registered for room ${cleanId}`,
      });
    }

    // ACTION 2: Trigger Notification to Host because Guest Joined
    if (action === 'trigger') {
      const delivered = await notifyHostOfGuest(cleanId, guestName);
      let fcmDelivered = false;

      if (typeof hostUid === 'string' && hostUid.trim()) {
        const authHeader = request.headers.get('authorization') || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (!idToken) {
          return NextResponse.json(
            { error: 'Unauthorized: missing Firebase ID token.' },
            { status: 401 }
          );
        }

        const adminAuth = getAdminAuth();
        if (!adminAuth) {
          return NextResponse.json(
            { error: 'Authentication service unavailable.' },
            { status: 503 }
          );
        }

        let callerUid: string;
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          callerUid = decoded.uid;
        } catch {
          return NextResponse.json(
            { error: 'Unauthorized: invalid Firebase ID token.' },
            { status: 401 }
          );
        }

        const cleanHostUid = hostUid.trim();
        if (cleanHostUid !== callerUid) {
          const adminDb = getAdminFirestore();
          const adminMessaging = getAdminMessaging();
          if (adminDb && adminMessaging) {
            const hostRef = adminDb.collection('users').doc(cleanHostUid);
            const hostSnap = await hostRef.get();
            const rawTokens = hostSnap.exists ? hostSnap.data()?.fcmTokens : null;
            const tokens: string[] = Array.isArray(rawTokens)
              ? rawTokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
              : [];

            if (tokens.length > 0) {
              const guestDisplay =
                typeof guestName === 'string' && guestName.trim()
                  ? guestName.trim().slice(0, 40)
                  : 'A challenger';
              const response = await adminMessaging.sendEachForMulticast({
                tokens,
                notification: {
                  title: 'LabasApp • Draugas prisijungė!',
                  body: `${guestDisplay} joined your battle room (#${cleanId}). Tap to start!`,
                },
                data: {
                  url: '/league',
                  type: 'battle_invite',
                  roomId: cleanId,
                },
              });

              fcmDelivered = response.successCount > 0;

              const invalidTokens: string[] = [];
              response.responses.forEach((res, idx) => {
                if (!res.success && res.error?.code && INVALID_FCM_ERROR_CODES.has(res.error.code)) {
                  invalidTokens.push(tokens[idx]);
                }
              });

              if (invalidTokens.length > 0) {
                await hostRef.update({
                  fcmTokens: FieldValue.arrayRemove(...invalidTokens),
                }).catch(() => {});
              }
            }
          }
        }
      }

      return NextResponse.json({
        delivered: delivered || fcmDelivered,
        webPushDelivered: delivered,
        fcmDelivered,
        roomId: cleanId,
      });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('[NOTIFY_API_ERROR]: Error processing push request:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
