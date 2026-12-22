import { NextRequest } from 'next/server';
import { getAdminAuth } from '@/lib/firebaseAdmin';

export interface VerifiedRequestUser {
  /** Whether Firebase Admin Auth is configured in this server environment. */
  configured: boolean;
  /** Verified Firebase UID, or null if unauthenticated / invalid token. */
  uid: string | null;
  email?: string | null;
  error?: string;
}

/**
 * Extracts `Authorization: Bearer <idToken>` from a NextRequest and verifies it
 * via Firebase Admin Auth (`getAdminAuth()?.verifyIdToken(token)`).
 */
export async function verifyRequestUser(
  req: NextRequest
): Promise<VerifiedRequestUser> {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return { configured: false, uid: null };
  }

  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return {
      configured: true,
      uid: null,
      error: 'Missing Authorization Bearer token.',
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    return {
      configured: true,
      uid: decoded.uid,
      email: decoded.email ?? null,
    };
  } catch (err) {
    return {
      configured: true,
      uid: null,
      error:
        err instanceof Error ? err.message : 'Invalid or expired authentication token.',
    };
  }
}
