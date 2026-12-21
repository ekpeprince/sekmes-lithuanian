import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

/**
 * Permanently deletes the authenticated user's Firestore data (recursively across
 * `users/{uid}` and all subcollections such as `curriculumProgress`, `examAttempts`,
 * `mistakes`, `history`, `token_claims`, `learning_logs`) AND their Firebase Auth record.
 *
 * Required by Apple App Store Guideline 5.1.1(v) and Google Play Data Deletion policy.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      return NextResponse.json(
        { error: 'Missing Authorization Bearer token.' },
        { status: 401 }
      );
    }

    const idToken = match[1].trim();
    const adminAuth = getAdminAuth();
    const adminDb = getAdminFirestore();

    if (!adminAuth || !adminDb) {
      return NextResponse.json(
        {
          error: 'Server Admin SDK not configured; falling back to client-side deletion.',
          fallbackToClient: true,
        },
        { status: 503 }
      );
    }

    // 1. Verify caller's Firebase ID token
    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;

    // 2. Recursively delete `users/{uid}` and all nested subcollections
    const userDocRef = adminDb.collection('users').doc(uid);
    await adminDb.recursiveDelete(userDocRef);

    // 3. Clean up any legacy league leaderboard docs & auth-linked telemetry events if present
    const legacyTiers = ['Geležis', 'Gelezis', 'Bronza', 'Sidabras', 'Auksas', 'Gintaras', 'Deimantas'];
    await Promise.allSettled([
      ...legacyTiers.map((tier) =>
        adminDb.collection('leaderboard').doc(tier).collection('members').doc(uid).delete()
      ),
      adminDb
        .collection('user_events')
        .where('authUid', '==', uid)
        .limit(500)
        .get()
        .then((snap) => Promise.all(snap.docs.map((d) => d.ref.delete()))),
    ]);

    // 4. Permanently delete the Firebase Auth account
    await adminAuth.deleteUser(uid);

    return NextResponse.json({
      deleted: true,
      uid,
    });
  } catch (err) {
    console.error('[ACCOUNT_DELETE_API_ERROR]:', err);
    return NextResponse.json(
      { error: (err as Error)?.message || 'Failed to permanently delete account.' },
      { status: 500 }
    );
  }
}
