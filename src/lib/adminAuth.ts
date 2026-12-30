import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin';

const RATE_WINDOW_MS = 60_000;
const MAX_ADMIN_REQUESTS_PER_WINDOW = 60;
const adminRateMap = new Map<string, number[]>();

export interface VerifiedAdmin {
  uid: string;
  email: string;
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const timestamps = (adminRateMap.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= MAX_ADMIN_REQUESTS_PER_WINDOW) {
    adminRateMap.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  adminRateMap.set(key, timestamps);
  return false;
}

function getAllowedAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((e) => e.toLowerCase().trim())
      .filter(Boolean)
  );
}

/**
 * Verifies the caller's Firebase ID token server-side and enforces admin authorization
 * via custom claim (`admin === true`) OR verified email in server-only `ADMIN_EMAILS`.
 */
export async function requireAdmin(
  request: NextRequest
): Promise<{ ok: true; admin: VerifiedAdmin } | { ok: false; response: NextResponse }> {
  const authHeader = request.headers.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!idToken) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Unauthorized: missing Bearer token.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Admin authentication service unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || 'unknown')
        : 'unknown';
    console.error('[ADMIN_AUTH_VERIFY_ERROR]:', code);
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Unauthorized: token verification failed (${code}).` },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const email = (decoded.email || '').toLowerCase().trim();
  const hasAdminClaim = decoded.admin === true;
  const allowedEmails = getAllowedAdminEmails();
  const isAllowedEmail = Boolean(email && decoded.email_verified === true && allowedEmails.has(email));

  if (!hasAdminClaim && !isAllowedEmail) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: administrator access required.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  if (isRateLimited(decoded.uid)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Too many admin requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': '15', 'Cache-Control': 'no-store' } }
      ),
    };
  }

  return {
    ok: true,
    admin: {
      uid: decoded.uid,
      email: email || decoded.uid,
    },
  };
}

export async function writeAdminAuditLog(params: {
  admin: VerifiedAdmin;
  action: string;
  targetUid?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const adminDb = getAdminFirestore();
  if (!adminDb) return;

  try {
    await adminDb.collection('admin_audit_logs').add({
      adminUid: params.admin.uid,
      adminEmail: params.admin.email,
      action: params.action,
      targetUid: params.targetUid || null,
      details: params.details || {},
      timestamp: FieldValue.serverTimestamp(),
      createdAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('[ADMIN_AUDIT_LOG_NOTICE]:', (err as Error)?.message || err);
  }
}
