import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

function verifyUnsubscribeSignature(uid: string, sig: string): boolean {
  const secret =
    process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    '';
  if (!secret || !uid || !sig) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`unsubscribe:${uid}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

async function applyOptOut(uid: string): Promise<{ ok: boolean; error?: string }> {
  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return { ok: false, error: 'Database service unavailable.' };
  }
  await adminDb
    .collection('users')
    .doc(uid)
    .set(
      {
        emailOptOut: true,
        emailOptOutAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  return { ok: true };
}

function renderHtml(title: string, message: string, status: number): NextResponse {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — LabasApp</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 48px 16px;">
  <div style="max-width: 460px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px;">
    <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #059669; margin: 0 0 8px;">LabasApp</p>
    <h1 style="font-size: 20px; font-weight: 700; margin: 0 0 10px;">${title}</h1>
    <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 20px;">${message}</p>
    <a href="https://www.labasapp.com/learn" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600;">Return to LabasApp</a>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const uid = (searchParams.get('uid') || '').trim();
  const sig = (searchParams.get('sig') || '').trim();

  if (!uid || !sig) {
    return renderHtml(
      'Invalid Unsubscribe Link',
      'This unsubscribe link is missing required parameters.',
      400
    );
  }

  if (!verifyUnsubscribeSignature(uid, sig)) {
    return renderHtml(
      'Invalid Unsubscribe Link',
      'This unsubscribe link could not be verified.',
      403
    );
  }

  try {
    const result = await applyOptOut(uid);
    if (!result.ok) {
      return renderHtml(
        'Temporarily Unavailable',
        'We could not update your email preferences right now. Please try again shortly.',
        503
      );
    }

    return renderHtml(
      'You Have Been Unsubscribed',
      'You will no longer receive LabasApp reminder or win-back emails. You can still sign in and learn Lithuanian anytime.',
      200
    );
  } catch (error) {
    console.error('[EMAIL_UNSUBSCRIBE_GET_ERROR]:', (error as Error)?.message || error);
    return renderHtml(
      'Something Went Wrong',
      'We could not process your unsubscribe request. Please try again shortly.',
      500
    );
  }
}

export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  let uid = (searchParams.get('uid') || '').trim();
  let sig = (searchParams.get('sig') || '').trim();

  if (!uid || !sig) {
    try {
      const contentType = request.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body = (await request.json()) as { uid?: string; sig?: string };
        uid = uid || (typeof body.uid === 'string' ? body.uid.trim() : '');
        sig = sig || (typeof body.sig === 'string' ? body.sig.trim() : '');
      }
    } catch {
      // Ignore malformed body if query params were expected
    }
  }

  if (!uid || !sig) {
    return NextResponse.json(
      { error: 'Missing uid or sig parameter.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!verifyUnsubscribeSignature(uid, sig)) {
    return NextResponse.json(
      { error: 'Invalid unsubscribe signature.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const result = await applyOptOut(uid);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'Service unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { ok: true, unsubscribed: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[EMAIL_UNSUBSCRIBE_POST_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to process unsubscribe request.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
