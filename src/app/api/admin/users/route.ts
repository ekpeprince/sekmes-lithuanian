import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin';
import { requireAdmin, writeAdminAuditLog } from '@/lib/adminAuth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const adminAuth = getAdminAuth();
  const adminDb = getAdminFirestore();
  if (!adminAuth || !adminDb) {
    return NextResponse.json(
      { error: 'Firebase Admin services unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { searchParams } = new URL(request.url);
  const uidParam = (searchParams.get('uid') || '').trim();
  const queryParam = (searchParams.get('q') || '').trim().toLowerCase();

  try {
    // Detailed read-only view for a single user
    if (uidParam) {
      const [authUser, userDocSnap, curriculumSnap, examSnap] = await Promise.all([
        adminAuth.getUser(uidParam).catch(() => null),
        adminDb.collection('users').doc(uidParam).get(),
        adminDb.collection('users').doc(uidParam).collection('curriculumProgress').get(),
        adminDb
          .collection('users')
          .doc(uidParam)
          .collection('examAttempts')
          .orderBy('createdAt', 'desc')
          .limit(10)
          .get()
          .catch(() => null),
      ]);

      if (!authUser && !userDocSnap.exists) {
        return NextResponse.json(
          { error: 'User not found.' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const docData = userDocSnap.exists ? userDocSnap.data() || {} : {};
      const nestedProgress =
        docData.progress && typeof docData.progress === 'object'
          ? (docData.progress as Record<string, unknown>)
          : {};

      const curriculumProgress = curriculumSnap.docs.map((d) => {
        const pd = d.data();
        return {
          moduleId: d.id,
          cefr: pd.cefr || null,
          completedNodes: Array.isArray(pd.completedNodes) ? pd.completedNodes.length : 0,
          checkpointPassed: Boolean(pd.checkpointPassed),
          bestScore: typeof pd.bestScore === 'number' ? pd.bestScore : null,
          attempts: typeof pd.attempts === 'number' ? pd.attempts : 0,
        };
      });

      const examAttempts = examSnap
        ? examSnap.docs.map((d) => {
            const ed = d.data();
            return {
              id: d.id,
              targetLevel: ed.targetLevel || null,
              overallScore: typeof ed.overallScore === 'number' ? ed.overallScore : 0,
              passed: Boolean(ed.passed),
              createdAtIso: ed.createdAtIso || null,
            };
          })
        : [];

      return NextResponse.json(
        {
          user: {
            uid: uidParam,
            email: authUser?.email || (typeof docData.email === 'string' ? docData.email : null),
            displayName:
              authUser?.displayName ||
              (typeof docData.displayName === 'string' ? docData.displayName : 'Learner'),
            disabled: Boolean(authUser?.disabled),
            emailVerified: Boolean(authUser?.emailVerified),
            createdAt: authUser?.metadata?.creationTime || null,
            lastSignInTime: authUser?.metadata?.lastSignInTime || null,
            xpBalance:
              typeof docData.xpBalance === 'number'
                ? docData.xpBalance
                : typeof docData.xp === 'number'
                ? docData.xp
                : 0,
            streak:
              typeof docData.streak === 'number'
                ? docData.streak
                : typeof nestedProgress.streak === 'number'
                ? nestedProgress.streak
                : 0,
            leagueTier:
              typeof docData.leagueTier === 'string'
                ? docData.leagueTier
                : typeof docData.league === 'string'
                ? docData.league
                : 'Geležis',
            lastActiveDate:
              typeof docData.lastActiveDate === 'string'
                ? docData.lastActiveDate
                : typeof nestedProgress.lastActiveDate === 'string'
                ? nestedProgress.lastActiveDate
                : null,
            fcmTokenCount: Array.isArray(docData.fcmTokens) ? docData.fcmTokens.length : 0,
            completedLessonsCount: Array.isArray(nestedProgress.completedLessons)
              ? nestedProgress.completedLessons.length
              : 0,
            mistakesCount: Array.isArray(nestedProgress.mistakesBank)
              ? nestedProgress.mistakesBank.length
              : 0,
            curriculumProgress,
            examAttempts,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // List users (Auth + Firestore merge, max 100)
    const listResult = await adminAuth.listUsers(100);
    const firestoreDocs = await Promise.all(
      listResult.users.map((u) => adminDb.collection('users').doc(u.uid).get())
    );

    const docMap = new Map<string, Record<string, unknown>>();
    firestoreDocs.forEach((snap) => {
      if (snap.exists) {
        docMap.set(snap.id, snap.data() || {});
      }
    });

    let users = listResult.users.map((u) => {
      const d = docMap.get(u.uid) || {};
      const nested =
        d.progress && typeof d.progress === 'object'
          ? (d.progress as Record<string, unknown>)
          : {};
      return {
        uid: u.uid,
        email: u.email || null,
        displayName:
          u.displayName || (typeof d.displayName === 'string' ? d.displayName : 'Learner'),
        disabled: Boolean(u.disabled),
        createdAt: u.metadata?.creationTime || null,
        lastSignInTime: u.metadata?.lastSignInTime || null,
        xpBalance:
          typeof d.xpBalance === 'number'
            ? d.xpBalance
            : typeof d.xp === 'number'
            ? d.xp
            : 0,
        streak:
          typeof d.streak === 'number'
            ? d.streak
            : typeof nested.streak === 'number'
            ? nested.streak
            : 0,
        leagueTier:
          typeof d.leagueTier === 'string'
            ? d.leagueTier
            : typeof d.league === 'string'
            ? d.league
            : 'Geležis',
        lastActiveDate:
          typeof d.lastActiveDate === 'string'
            ? d.lastActiveDate
            : typeof nested.lastActiveDate === 'string'
            ? nested.lastActiveDate
            : null,
        fcmTokenCount: Array.isArray(d.fcmTokens) ? d.fcmTokens.length : 0,
      };
    });

    if (queryParam) {
      users = users.filter(
        (u) =>
          u.uid.toLowerCase().includes(queryParam) ||
          (u.email && u.email.toLowerCase().includes(queryParam)) ||
          u.displayName.toLowerCase().includes(queryParam)
      );
    }

    users.sort((a, b) => b.xpBalance - a.xpBalance);

    return NextResponse.json(
      { users, total: users.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[ADMIN_USERS_GET_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to load users.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return NextResponse.json(
      { error: 'Firebase Admin Auth unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const targetUid = typeof body?.targetUid === 'string' ? body.targetUid.trim() : '';

    if (!targetUid) {
      return NextResponse.json(
        { error: 'Missing targetUid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (action === 'disable' || action === 'enable') {
      if (targetUid === guard.admin.uid && action === 'disable') {
        return NextResponse.json(
          { error: 'You cannot disable your own admin account.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const disabled = action === 'disable';
      await adminAuth.updateUser(targetUid, { disabled });
      if (disabled) {
        await adminAuth.revokeRefreshTokens(targetUid);
      }

      await writeAdminAuditLog({
        admin: guard.admin,
        action: disabled ? 'USER_DISABLED' : 'USER_ENABLED',
        targetUid,
      });

      return NextResponse.json(
        { ok: true, targetUid, disabled },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (action === 'reset_password') {
      const targetUser = await adminAuth.getUser(targetUid);
      if (!targetUser.email) {
        return NextResponse.json(
          { error: 'Target user does not have an email address.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const resetLink = await adminAuth.generatePasswordResetLink(targetUser.email);

      await writeAdminAuditLog({
        admin: guard.admin,
        action: 'USER_PASSWORD_RESET_LINK_GENERATED',
        targetUid,
      });

      return NextResponse.json(
        { ok: true, targetUid, resetLink },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { error: 'Unsupported action.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[ADMIN_USERS_POST_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to execute admin user action.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
