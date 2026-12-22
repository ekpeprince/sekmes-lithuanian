import { NextRequest, NextResponse } from 'next/server';
import type { LiveServerMessage } from '@google/genai';
import {
  AISTE_LANGUAGE_CODE,
  AISTE_VOICE_MIME_TYPE,
  GEMINI_LIVE_MODEL,
  connectAisteLiveSession,
  createAisteLiveSessionBootstrap,
  getAisteVoiceBase64,
  type AisteLiveConfigOptions,
} from '@/lib/geminiLive';
import {
  buildAisteNsaExamPrompt,
  SUBMIT_NSA_EXAM_SCORE_TOOL,
  type NsaExamLevel,
} from '@/lib/aiste-exam-simulator';

export const runtime = 'nodejs';
export const maxDuration = 30;

interface LiveTutorRequest {
  action?: 'token' | 'turn';
  message?: string;
  audio?: string;
  audioMimeType?: string;
  scenario?: string;
  customTopic?: string;
  customRole?: string;
  learnerMemory?: string;
  systemInstruction?: string;
  completedModuleIds?: string[];
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const DAILY_LIVE_SESSION_LIMIT = 15;
const ipRequestHistory = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = ipRequestHistory.get(ip) || [];
  const validTimestamps = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);

  if (validTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    ipRequestHistory.set(ip, validTimestamps);
    return true;
  }

  validTimestamps.push(now);
  ipRequestHistory.set(ip, validTimestamps);
  return false;
}

export async function GET() {
  try {
    const base64 = getAisteVoiceBase64();
    const pcmBytes = Buffer.byteLength(base64, 'base64');
    const durationSeconds = Number((pcmBytes / (24000 * 2)).toFixed(2));

    return NextResponse.json({
      ok: true,
      model: GEMINI_LIVE_MODEL,
      languageCode: AISTE_LANGUAGE_CODE,
      mimeType: AISTE_VOICE_MIME_TYPE,
      pcmBytes,
      durationSeconds,
    });
  } catch (error) {
    console.error('[GEMINI_LIVE_GET_ERROR]:', error);
    return NextResponse.json(
      { error: 'Failed to load Aistė replicated voice PCM asset.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: 'Too many live voice requests. Please wait a minute.' },
        { status: 429 }
      );
    }

    // Require a valid Firebase ID token when Firebase Admin Auth is configured
    let verifiedUid: string | null = null;
    try {
      const { verifyRequestUser } = await import('@/lib/verifyAuth');
      const authResult = await verifyRequestUser(req);
      if (authResult.configured && !authResult.uid) {
        return NextResponse.json(
          { error: 'Please sign in to start a live voice session with Aistė.' },
          { status: 401 }
        );
      }
      verifiedUid = authResult.uid;
    } catch (authErr) {
      console.warn(
        '[LIVE_AUTH_IMPORT_NOTICE]:',
        authErr instanceof Error ? authErr.message : String(authErr)
      );
    }

    // Enforce daily per-user cap (15 live sessions per UTC day) when Firestore Admin is available
    if (verifiedUid) {
      try {
        const [{ getAdminFirestore }, { FieldValue }] = await Promise.all([
          import('@/lib/firebaseAdmin'),
          import('firebase-admin/firestore'),
        ]);
        const adminDb = getAdminFirestore();
        if (adminDb) {
          const utcDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
          const counterRef = adminDb
            .collection('usage_limits')
            .doc(`${verifiedUid}_live_${utcDate}`);

          const allowed = await adminDb.runTransaction(async (tx) => {
            const snap = await tx.get(counterRef);
            const currentCount = snap.exists ? Number(snap.data()?.count || 0) : 0;
            if (currentCount >= DAILY_LIVE_SESSION_LIMIT) {
              return false;
            }
            tx.set(
              counterRef,
              {
                uid: verifiedUid,
                date: utcDate,
                count: currentCount + 1,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            return true;
          });

          if (!allowed) {
            return NextResponse.json(
              {
                error:
                  'You have reached your daily limit of 15 live voice sessions. Please try again tomorrow.',
              },
              { status: 429 }
            );
          }
        }
      } catch (capErr) {
        // Fail open on transient Firestore errors so learners are not blocked
        console.warn(
          '[LIVE_DAILY_CAP_NOTICE]:',
          capErr instanceof Error ? capErr.message : String(capErr)
        );
      }
    }

    const body: LiveTutorRequest = await req.json().catch(() => ({}));
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is missing. Configure GEMINI_API_KEY in .env.local or Vercel.' },
        { status: 500 }
      );
    }

    const options: AisteLiveConfigOptions = {
      scenario: body.scenario,
      customTopic: body.customTopic,
      customRole: body.customRole,
      learnerMemory: body.learnerMemory,
      systemInstruction: body.systemInstruction,
    };

    // If the user selected NŠA Speaking Exam mode (A1 or A2), inject RAG-grounded
    // rubric & grammar rules plus the `submit_nsa_exam_score` function tool.
    if (body.scenario === 'nsa-exam-a1' || body.scenario === 'nsa-exam-a2') {
      const level: NsaExamLevel = body.scenario === 'nsa-exam-a2' ? 'A2' : 'A1';
      let ragContext = '';
      try {
        const { retrieveLithuanianContext } = await import(
          '@/lib/rag/retrieve-lithuanian-context'
        );
        const [rubricRag, grammarRag] = await Promise.all([
          retrieveLithuanianContext({
            query: `NŠA ${level} speaking oral exam rubric 3 parts interview`,
            category: 'nsa_rubric',
            topK: 2,
          }),
          retrieveLithuanianContext({
            query: `${level} Lithuanian cases verbs everyday topics`,
            cefr: level,
            topK: 3,
          }),
        ]);

        ragContext = [rubricRag.formattedContext, grammarRag.formattedContext]
          .filter(Boolean)
          .join('\n\n---\n\n');
      } catch (ragErr) {
        console.warn('[LIVE_NSA_RAG_FALLBACK]:', (ragErr as Error)?.message || ragErr);
      }

      options.systemInstruction = buildAisteNsaExamPrompt(
        level,
        ragContext,
        Array.isArray(body.completedModuleIds) ? body.completedModuleIds : []
      );
      options.tools = [{ functionDeclarations: [SUBMIT_NSA_EXAM_SCORE_TOOL] }];
    }

    const hasTurnInput = Boolean(body.message?.trim() || body.audio);

    // 1. Bootstrap browser WebSocket session (ephemeral token + server-built LiveConnectConfig)
    if (body.action === 'token' || !hasTurnInput) {
      const { authToken, model, config } = await createAisteLiveSessionBootstrap({
        apiKey,
        options,
      });

      return NextResponse.json({
        token: authToken.name,
        model,
        config,
        languageCode: AISTE_LANGUAGE_CODE,
        mimeType: AISTE_VOICE_MIME_TYPE,
      });
    }

    // 2. Execute a live turn on the server and return 24kHz PCM audio + transcripts
    const pcmChunks: Buffer[] = [];
    let outputTranscript = '';
    let inputTranscript = '';

    let resolveTurn!: () => void;
    let rejectTurn!: (err: Error) => void;
    const turnCompleted = new Promise<void>((resolve, reject) => {
      resolveTurn = resolve;
      rejectTurn = reject;
    });
    turnCompleted.catch(() => {});

    const timeoutId = setTimeout(() => {
      rejectTurn(new Error('Gemini Live turn timed out after 25s.'));
    }, 25000);

    const session = await connectAisteLiveSession({
      apiKey,
      options,
      callbacks: {
        onmessage: (msg: LiveServerMessage) => {
          const content = msg.serverContent;
          if (!content) return;

          if (content.modelTurn?.parts) {
            for (const part of content.modelTurn.parts) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
          }

          if (content.inputTranscription?.text) {
            inputTranscript += content.inputTranscription.text;
          }

          if (content.outputTranscription?.text) {
            outputTranscript += content.outputTranscription.text;
          }

          if (content.turnComplete) {
            resolveTurn();
          }
        },
        onerror: (event: ErrorEvent) => {
          rejectTurn(new Error(event.message || 'Gemini Live WebSocket error.'));
        },
        onclose: () => {
          resolveTurn();
        },
      },
    });

    try {
      if (body.audio) {
        session.sendRealtimeInput({
          audio: {
            data: body.audio,
            mimeType: body.audioMimeType || 'audio/pcm;rate=16000',
          },
        });
        session.sendRealtimeInput({ audioStreamEnd: true });
      } else if (body.message?.trim()) {
        session.sendRealtimeInput({ text: body.message.trim() });
      }

      await turnCompleted;
    } finally {
      clearTimeout(timeoutId);
      try {
        session.close();
      } catch {
        // Ignore close errors
      }
    }

    const mergedPcm = Buffer.concat(pcmChunks);
    return NextResponse.json({
      model: GEMINI_LIVE_MODEL,
      audioBase64: mergedPcm.toString('base64'),
      mimeType: AISTE_VOICE_MIME_TYPE,
      transcript: outputTranscript.trim(),
      inputTranscript: inputTranscript.trim(),
    });
  } catch (error) {
    console.error('[GEMINI_LIVE_POST_ERROR]:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to communicate with Gemini Live.',
      },
      { status: 502 }
    );
  }
}
