import { NextRequest } from 'next/server';
import { GoogleGenAI, Modality } from '@google/genai';
import { pcm24kToWav } from '@/lib/geminiLive';
import { verifyRequestUser } from '@/lib/verifyAuth';

export const runtime = 'nodejs';
export const maxDuration = 20; // Hard cap: never allow a 300s Vercel hang again

const TTS_MODEL = process.env.AISTE_TTS_MODEL || 'gemini-3.8-flash-lite-tts';
const TTS_TIMEOUT_MS = 12_000;
const MAX_TTS_CACHE_ENTRIES = 200;
const ttsWavCache = new Map<string, Buffer>();

const TTS_RATE_LIMIT_WINDOW_MS = 60_000;
const TTS_MAX_UNCACHED_PER_WINDOW = 30;
const ttsIpHistory = new Map<string, number[]>();

function isUpstreamQuotaError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: number; message?: string } | null;
  if (errObj?.status === 429 || errObj?.code === 429) return true;
  const msg = (errObj?.message || String(error || '')).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('quota')
  );
}

function extractRetryAfterSeconds(error: unknown, fallback = 15): number {
  const errObj = error as { message?: string; details?: unknown } | null;
  const raw = `${errObj?.message || ''} ${
    errObj?.details ? JSON.stringify(errObj.details) : ''
  }`;
  const retryDelayMatch = raw.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  const retryInMatch = raw.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*s/i);
  const matched = retryDelayMatch?.[1] || retryInMatch?.[1];
  if (!matched) return fallback;
  const parsed = Math.ceil(Number(matched));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(5, Math.min(120, parsed));
}

function isTtsRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = ttsIpHistory.get(ip) || [];
  const valid = timestamps.filter((t) => now - t < TTS_RATE_LIMIT_WINDOW_MS);
  if (valid.length >= TTS_MAX_UNCACHED_PER_WINDOW) {
    ttsIpHistory.set(ip, valid);
    return true;
  }
  valid.push(now);
  ttsIpHistory.set(ip, valid);
  return false;
}

async function synthesizeLithuanianWav(text: string): Promise<Buffer> {
  const cacheKey = text.trim();
  const cached = ttsWavCache.get(cacheKey);
  if (cached) return cached;

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or GOOGLE_API_KEY environment variable.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta' },
  });

  // Optional stored Voices API ID (voice_... / voicekey_...) for Aistė's custom voice;
  // falls back to a prebuilt voice so lesson audio works immediately.
  const customVoiceId = process.env.AISTE_TTS_VOICE_ID?.trim();
  const voiceConfig = customVoiceId
    ? { voice: customVoiceId }
    : { prebuiltVoiceConfig: { voiceName: process.env.AISTE_TTS_VOICE_NAME || 'Kore' } };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

  try {
    const response = await ai.models.generateContent({
      model: TTS_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cacheKey,
              speechMetadata: {
                style:
                  'Warm, friendly, encouraging Lithuanian language tutor voice speaking clear standard Lithuanian (Bendrinė lietuvių kalba) with natural expressive intonation, gentle pauses between clauses, and a smooth, unhurried ending on the final syllable.',
              },
            } as any,
          ],
        },
      ],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          languageCode: 'lt-LT',
          voiceConfig: voiceConfig as any,
        },
        abortSignal: controller.signal,
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => p.inlineData?.data);
    if (!audioPart?.inlineData?.data) {
      throw new Error('No audio data returned from Gemini TTS.');
    }

    const rawBytes = Buffer.from(audioPart.inlineData.data, 'base64');
    const isAlreadyWav =
      rawBytes.length >= 4 && rawBytes.subarray(0, 4).toString('ascii') === 'RIFF';
    // Append 400ms of trailing silence (24kHz * 2 bytes/sample * 0.4s = 19200 bytes)
    // so HTML5 <audio> never clips the final syllable at 1.1x playback rate.
    const trailingSilence = Buffer.alloc(19200);
    const wavBuffer = isAlreadyWav
      ? rawBytes
      : pcm24kToWav(Buffer.concat([rawBytes, trailingSilence]), 24000, 1);

    if (ttsWavCache.size >= MAX_TTS_CACHE_ENTRIES) {
      const oldestKey = ttsWavCache.keys().next().value;
      if (oldestKey !== undefined) ttsWavCache.delete(oldestKey);
    }
    ttsWavCache.set(cacheKey, wavBuffer);

    return wavBuffer;
  } finally {
    clearTimeout(timer);
  }
}

async function handleTtsRequest(rawText: string, request: NextRequest, isGet: boolean) {
  // Require Firebase ID token when Firebase Admin Auth is configured
  const authResult = await verifyRequestUser(request);
  if (authResult.configured && !authResult.uid) {
    return Response.json(
      { error: authResult.error || 'Please sign in to play audio.' },
      {
        status: 401,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const text = (rawText || '').trim();
  if (!text) {
    return new Response('Missing text parameter', { status: 400 });
  }

  let naturalSpeech = text.replace(/!{2,}/g, '!');
  naturalSpeech = naturalSpeech.replace(/\.{2,}/g, '.');
  naturalSpeech = naturalSpeech.replace(/([,?.!])(?=[^\s])/g, '$1 ');
  naturalSpeech = naturalSpeech.replace(/\s+/g, ' ').trim();

  if (!naturalSpeech) {
    return new Response('Missing text parameter', { status: 400 });
  }

  let normalizedSlice = naturalSpeech.slice(0, 300).trim();
  if (!/[.!?]$/.test(normalizedSlice)) {
    normalizedSlice = `${normalizedSlice}.`;
  }

  // Rate-limit only uncached requests (in-memory cache hits cost $0)
  if (!ttsWavCache.has(normalizedSlice)) {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      '127.0.0.1';
    const rateLimitKey = authResult.uid ? `user:${authResult.uid}` : `ip:${ip}`;
    if (isTtsRateLimited(rateLimitKey)) {
      return Response.json(
        { error: 'Too many audio requests. Please wait a moment and try again.' },
        {
          status: 429,
          headers: {
            'Retry-After': '15',
            'Cache-Control': 'no-store',
          },
        }
      );
    }
  }

  try {
    const wavBuffer = await synthesizeLithuanianWav(normalizedSlice);
    const headers: Record<string, string> = {
      'Content-Type': 'audio/wav',
      'Cache-Control': isGet
        ? 'private, max-age=604800'
        : 'private, max-age=86400',
    };
    return new Response(new Uint8Array(wavBuffer), {
      status: 200,
      headers,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    const isQuota = !isTimeout && isUpstreamQuotaError(error);
    console.error('[AISTE_TTS_ERROR]:', {
      model: TTS_MODEL,
      isTimeout,
      isQuota,
      message: error instanceof Error ? error.message : String(error),
    });
    if (isQuota) {
      const retryAfter = extractRetryAfterSeconds(error, 15);
      return Response.json(
        { error: 'Voice service is busy. Please try again shortly.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfter),
            'Cache-Control': 'no-store',
          },
        }
      );
    }
    return new Response(
      isTimeout ? 'Aistė voice synthesis timed out' : 'Aistė voice synthesis failed',
      {
        status: isTimeout ? 504 : 500,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  return handleTtsRequest(searchParams.get('text') || '', request, true);
}

export async function POST(request: NextRequest) {
  let text = '';
  try {
    const body = await request.json();
    text = body.text || '';
  } catch {
    const { searchParams } = new URL(request.url);
    text = searchParams.get('text') || '';
  }
  return handleTtsRequest(text, request, false);
}
