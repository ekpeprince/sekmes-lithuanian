import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EMAILS_PER_RUN = 50;
const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.labasapp.com').replace(/\/+$/, '');

type WinbackBucket = 'd3' | 'd7';

interface DryRunCandidate {
  uid: string;
  displayName: string;
  email: string;
  lastActiveDate: string;
  inactiveDays: number;
  bucket: WinbackBucket;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseYmdUtcMs(ymd: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

function signUnsubscribeToken(uid: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`unsubscribe:${uid}`)
    .digest('hex');
}

function buildWinbackEmail(params: {
  displayName: string;
  bucket: WinbackBucket;
  inactiveDays: number;
  unsubscribeUrl: string;
}): { subject: string; html: string; text: string } {
  const firstName = params.displayName.trim().split(/\s+/)[0] || 'there';
  const safeName = escapeHtml(firstName);
  const learnUrl = `${APP_BASE_URL}/learn`;
  const tutorUrl = `${APP_BASE_URL}/tutor`;

  const isDay7 = params.bucket === 'd7';
  const subject = isDay7
    ? 'Labas! Come back for a 3-minute Lithuanian refresher'
    : 'Labas! Keep your Lithuanian momentum going';

  const heading = isDay7
    ? `Labas, ${safeName}! Ready to jump back in?`
    : `Labas, ${safeName}! Your Lithuanian practice is waiting`;

  const intro = isDay7
    ? `It has been ${params.inactiveDays} days since your last session on LabasApp. Even a quick 3-minute lesson or a short chat with Aistė helps lock in what you already learned.`
    : `It has been ${params.inactiveDays} days since your last Lithuanian session. A quick 3-minute lesson today is all it takes to stay sharp and keep building fluency.`;

  const ctaLabel = isDay7 ? 'Start a 3-Minute Refresher' : 'Continue Learning Lithuanian';
  const ctaHref = isDay7 ? tutorUrl : learnUrl;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; line-height: 1.6; padding: 24px 16px;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #059669; margin: 0 0 8px;">LabasApp • Learn Lithuanian</p>
      <h2 style="font-size: 22px; font-weight: 700; margin: 0 0 12px; color: #0f172a;">${heading}</h2>
      <p style="font-size: 15px; color: #334155; margin: 0 0 20px;">${escapeHtml(intro)}</p>
      <p style="margin: 0 0 24px;">
        <a href="${escapeHtml(ctaHref)}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-weight: 600; font-size: 14px;">${escapeHtml(ctaLabel)}</a>
      </p>
      <p style="font-size: 13px; color: #64748b; margin: 0 0 16px;">
        Tip: Practice speaking anytime with <a href="${escapeHtml(tutorUrl)}" style="color: #059669; text-decoration: underline;">Aistė AI Tutor</a>.
      </p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
      <p style="font-size: 12px; color: #94a3b8; margin: 0;">
        You received this reminder because you have a LabasApp account without push notifications enabled.
        <a href="${escapeHtml(params.unsubscribeUrl)}" style="color: #64748b; text-decoration: underline;">Unsubscribe from reminder emails</a>.
      </p>
    </div>
  `;

  const text = [
    isDay7
      ? `Labas, ${firstName}! Ready to jump back in?`
      : `Labas, ${firstName}! Your Lithuanian practice is waiting.`,
    '',
    intro,
    '',
    `${ctaLabel}: ${ctaHref}`,
    `Practice with Aistė AI Tutor: ${tutorUrl}`,
    '',
    `Unsubscribe from reminder emails: ${params.unsubscribeUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const dryRun =
    searchParams.get('dryRun') === '1' ||
    searchParams.get('dryRun') === 'true';

  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  const authHeader = request.headers.get('authorization') || '';
  const isCronAuthorized =
    Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

  if (!isCronAuthorized) {
    if (dryRun) {
      const guard = await requireAdmin(request);
      if (!guard.ok) return guard.response;
    } else {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  const adminDb = getAdminFirestore();
  const adminAuth = getAdminAuth();
  if (!adminDb || !adminAuth) {
    return NextResponse.json(
      { error: 'Firebase Admin is not configured.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const unsubscribeSecret =
    process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim() || cronSecret;
  if (!dryRun && !unsubscribeSecret) {
    return NextResponse.json(
      { error: 'EMAIL_UNSUBSCRIBE_SECRET or CRON_SECRET is required.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim() || '';
  const resendFrom =
    process.env.RESEND_FROM_EMAIL?.trim() || 'LabasApp <onboarding@resend.dev>';

  const now = new Date();
  const nowMs = now.getTime();
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  try {
    // 1. Load Firestore user docs and Firebase Auth users (up to 5,000)
    const usersSnap = await adminDb.collection('users').get();
    const docMap = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
    usersSnap.docs.forEach((docSnap) => {
      docMap.set(docSnap.id, docSnap);
    });

    const authUsers: Array<{
      uid: string;
      email: string | null;
      displayName: string;
      disabled: boolean;
    }> = [];

    let nextPageToken: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      const listed = await adminAuth.listUsers(1000, nextPageToken);
      for (const u of listed.users) {
        authUsers.push({
          uid: u.uid,
          email: u.email?.trim() || null,
          displayName: u.displayName?.trim() || '',
          disabled: Boolean(u.disabled),
        });
      }
      if (!listed.pageToken) break;
      nextPageToken = listed.pageToken;
    }

    let eligibleD3 = 0;
    let eligibleD7 = 0;
    let sentD3 = 0;
    let sentD7 = 0;
    let failedCount = 0;
    let skippedNoEmail = 0;
    let skippedDisabled = 0;
    let skippedOptOut = 0;
    let skippedHasPush = 0;
    let skippedActiveOrUnknown = 0;
    let skippedAlreadySent = 0;
    const sampleCandidates: DryRunCandidate[] = [];

    for (const authUser of authUsers) {
      if (authUser.disabled) {
        skippedDisabled += 1;
        continue;
      }

      const docSnap = docMap.get(authUser.uid);
      const data = docSnap ? docSnap.data() || {} : {};
      const nested =
        data.progress && typeof data.progress === 'object'
          ? (data.progress as Record<string, unknown>)
          : {};

      const email =
        authUser.email ||
        (typeof data.email === 'string' ? data.email.trim() : '');
      if (!email || !email.includes('@')) {
        skippedNoEmail += 1;
        continue;
      }

      if (data.emailOptOut === true) {
        skippedOptOut += 1;
        continue;
      }

      const rawTokens = data.fcmTokens;
      const fcmTokenCount = Array.isArray(rawTokens)
        ? rawTokens.filter(
            (t): t is string => typeof t === 'string' && t.trim().length > 0
          ).length
        : 0;
      if (fcmTokenCount > 0) {
        skippedHasPush += 1;
        continue;
      }

      const lastActiveDate =
        typeof data.lastActiveDate === 'string' && data.lastActiveDate.trim()
          ? data.lastActiveDate.trim()
          : typeof nested.lastActiveDate === 'string' &&
            nested.lastActiveDate.trim()
          ? nested.lastActiveDate.trim()
          : '';

      const lastActiveMs = lastActiveDate ? parseYmdUtcMs(lastActiveDate) : null;
      if (lastActiveMs === null) {
        skippedActiveOrUnknown += 1;
        continue;
      }

      const inactiveDays = Math.floor((todayUtcMs - lastActiveMs) / ONE_DAY_MS);
      if (inactiveDays < 3) {
        skippedActiveOrUnknown += 1;
        continue;
      }

      const winbackEmails =
        data.winbackEmails && typeof data.winbackEmails === 'object'
          ? (data.winbackEmails as Record<string, unknown>)
          : {};
      const d3SentAt =
        typeof winbackEmails.d3SentAt === 'number' ? winbackEmails.d3SentAt : null;
      const d7SentAt =
        typeof winbackEmails.d7SentAt === 'number' ? winbackEmails.d7SentAt : null;

      let bucket: WinbackBucket | null = null;
      if (inactiveDays >= 7) {
        if (!d7SentAt) bucket = 'd7';
      } else if (inactiveDays >= 3) {
        if (!d3SentAt) bucket = 'd3';
      }

      if (!bucket) {
        skippedAlreadySent += 1;
        continue;
      }

      if (bucket === 'd7') {
        eligibleD7 += 1;
      } else {
        eligibleD3 += 1;
      }

      const displayName =
        authUser.displayName ||
        (typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName.trim()
          : 'Learner');

      if (dryRun) {
        if (sampleCandidates.length < 15) {
          sampleCandidates.push({
            uid: authUser.uid,
            displayName,
            email,
            lastActiveDate,
            inactiveDays,
            bucket,
          });
        }
        continue;
      }

      if (!resendApiKey) {
        continue;
      }

      if (sentD3 + sentD7 >= MAX_EMAILS_PER_RUN) {
        break;
      }

      const sig = signUnsubscribeToken(authUser.uid, unsubscribeSecret);
      const unsubscribeUrl = `${APP_BASE_URL}/api/email/unsubscribe?uid=${encodeURIComponent(
        authUser.uid
      )}&sig=${encodeURIComponent(sig)}`;

      const { subject, html, text } = buildWinbackEmail({
        displayName,
        bucket,
        inactiveDays,
        unsubscribeUrl,
      });

      try {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [email],
            subject,
            html,
            text,
            headers: {
              'List-Unsubscribe': `<${unsubscribeUrl}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          }),
        });

        if (!resendRes.ok) {
          failedCount += 1;
          console.error('[WINBACK_RESEND_ERROR]:', {
            uid: authUser.uid,
            bucket,
            status: resendRes.status,
          });
          continue;
        }

        const markerUpdate =
          bucket === 'd7'
            ? {
                winbackEmails: {
                  d7SentAt: nowMs,
                  lastBucket: 'd7',
                },
              }
            : {
                winbackEmails: {
                  d3SentAt: nowMs,
                  lastBucket: 'd3',
                },
              };

        await adminDb
          .collection('users')
          .doc(authUser.uid)
          .set(markerUpdate, { merge: true });

        if (bucket === 'd7') {
          sentD7 += 1;
        } else {
          sentD3 += 1;
        }
      } catch (sendErr) {
        failedCount += 1;
        console.error('[WINBACK_SEND_EXCEPTION]:', {
          uid: authUser.uid,
          bucket,
          message: sendErr instanceof Error ? sendErr.message : String(sendErr),
        });
      }
    }

    if (!dryRun) {
      await adminDb
        .collection('system_config')
        .doc('last_winback_cron_stats')
        .set(
          {
            serverDateUtc: now.toISOString().slice(0, 10),
            scanned: authUsers.length,
            eligibleD3,
            eligibleD7,
            sent: sentD3 + sentD7,
            sentD3,
            sentD7,
            failedCount,
            skippedNoEmail,
            skippedDisabled,
            skippedOptOut,
            skippedHasPush,
            skippedActiveOrUnknown,
            skippedAlreadySent,
            ranAtMs: nowMs,
          },
          { merge: true }
        )
        .catch(() => {});
    }

    return NextResponse.json(
      {
        ok: true,
        dryRun,
        serverDateUtc: now.toISOString().slice(0, 10),
        scanned: authUsers.length,
        resendConfigured: Boolean(resendApiKey),
        eligibleD3,
        eligibleD7,
        sent: sentD3 + sentD7,
        sentD3,
        sentD7,
        failedCount,
        skipped: {
          noEmail: skippedNoEmail,
          disabled: skippedDisabled,
          optOut: skippedOptOut,
          hasPush: skippedHasPush,
          activeOrUnknown: skippedActiveOrUnknown,
          alreadySent: skippedAlreadySent,
        },
        ...(dryRun ? { sampleCandidates } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[CRON_WINBACK_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to process win-back emails.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
