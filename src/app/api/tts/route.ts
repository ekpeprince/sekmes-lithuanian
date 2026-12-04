import { NextRequest } from 'next/server';
import { synthesizeAisteSpeechWav } from '@/lib/geminiLive';

export const runtime = 'nodejs';

async function handleTtsRequest(rawText: string) {
  const text = (rawText || '').trim();
  if (!text) {
    return new Response('Missing text parameter', { status: 400 });
  }

  try {
    // Normalize punctuation and whitespace for clean Lithuanian prosody
    let naturalSpeech = text.replace(/!+/g, '.');
    naturalSpeech = naturalSpeech.replace(/\.{2,}/g, '.');
    naturalSpeech = naturalSpeech.replace(/([,?.])(?=[^\s])/g, '$1 ');
    naturalSpeech = naturalSpeech.replace(/\s+/g, ' ').trim();

    if (!naturalSpeech) {
      return new Response('Missing text parameter', { status: 400 });
    }

    const wavBuffer = await synthesizeAisteSpeechWav(naturalSpeech.slice(0, 300));
    const body = new Uint8Array(wavBuffer);

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    });
  } catch (error) {
    console.error('[AISTE_TTS_ERROR]:', error);
    return new Response('Aistė voice synthesis failed', { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const text = searchParams.get('text') || '';
  return handleTtsRequest(text);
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
