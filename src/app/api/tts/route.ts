import { NextRequest } from 'next/server';
import { GoogleGenAI, Modality } from '@google/genai';
import { pcm24kToWav } from '@/lib/geminiLive';

export const runtime = 'nodejs';
export const maxDuration = 20; // Hard cap: never allow a 300s Vercel hang again

const TTS_MODEL = process.env.AISTE_TTS_MODEL || 'gemini-3.8-flash-lite-tts';
const TTS_TIMEOUT_MS = 12_000;
const MAX_TTS_CACHE_ENTRIES = 200;
const ttsWavCache = new Map<string, Buffer>();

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
                  'Warm, natural, clear standard Lithuanian (Bendrinė lietuvių kalba) pronunciation at a slightly brisk, natural conversational pace.',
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
    const wavBuffer = isAlreadyWav ? rawBytes : pcm24kToWav(rawBytes, 24000, 1);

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

async function handleTtsRequest(rawText: string) {
  const text = (rawText || '').trim();
  if (!text) {
    return new Response('Missing text parameter', { status: 400 });
  }

  let naturalSpeech = text.replace(/!+/g, '.');
  naturalSpeech = naturalSpeech.replace(/\.{2,}/g, '.');
  naturalSpeech = naturalSpeech.replace(/([,?.])(?=[^\s])/g, '$1 ');
  naturalSpeech = naturalSpeech.replace(/\s+/g, ' ').trim();

  if (!naturalSpeech) {
    return new Response('Missing text parameter', { status: 400 });
  }

  try {
    const wavBuffer = await synthesizeLithuanianWav(naturalSpeech.slice(0, 300));
    return new Response(new Uint8Array(wavBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    console.error('[AISTE_TTS_ERROR]:', {
      model: TTS_MODEL,
      isTimeout,
      message: error instanceof Error ? error.message : String(error),
    });
    return new Response(
      isTimeout ? 'Aistė voice synthesis timed out' : 'Aistė voice synthesis failed',
      { status: isTimeout ? 504 : 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  return handleTtsRequest(searchParams.get('text') || '');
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
  return handleTtsRequest(text);
}
