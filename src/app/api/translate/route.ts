import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

export const runtime = 'nodejs';

const TRANSLATE_MODEL = 'gemini-3.5-flash-lite';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { text?: string };
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!text) {
      return NextResponse.json(
        { error: 'Missing text to translate.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured.' },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: TRANSLATE_MODEL,
      contents: `Translate the following Lithuanian spoken tutor reply into natural, concise English.
Output ONLY the plain English translation — no quotation marks, no markdown, no labels, and no commentary.

Lithuanian text:
${text}`,
      config: {
        temperature: 0.1,
        maxOutputTokens: 256,
      },
    });

    const translation = (response.text || '')
      .trim()
      .replace(/^["'„“]+|["'„“]+$/g, '')
      .trim();

    if (!translation) {
      return NextResponse.json(
        { error: 'Translation returned empty.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ translation });
  } catch (error) {
    console.error('[TRANSLATE_API_ERROR]:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to translate message.',
      },
      { status: 502 }
    );
  }
}
