import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { retrieveLithuanianContext } from '@/lib/rag/retrieve-lithuanian-context';
import type { RagCefrLevel } from '@/data/lithuanian-rag-corpus';

export const runtime = 'nodejs';

interface ExplainMistakeRequest {
  cefr?: RagCefrLevel;
  moduleId?: string;
  grammarTopic?: string;
  prompt?: string;
  sentence?: string;
  userAnswer?: string;
  correctAnswer?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body: ExplainMistakeRequest = await req.json();
    const userAnswer = (body.userAnswer || '').trim();
    const correctAnswer = (body.correctAnswer || '').trim();

    if (!userAnswer || !correctAnswer) {
      return NextResponse.json(
        { error: 'Both userAnswer and correctAnswer are required.' },
        { status: 400 }
      );
    }

    const ragQuery = [
      body.grammarTopic || '',
      body.sentence || '',
      `user answered: ${userAnswer}`,
      `correct answer: ${correctAnswer}`,
    ]
      .filter(Boolean)
      .join(' | ');

    // Retrieve top 3 verified Lithuanian grammar/case rules via Firestore Vector Search RAG
    const rag = await retrieveLithuanianContext({
      query: ragQuery,
      cefr: body.cefr,
      topK: 3,
    });

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        explanation: `Teisingas atsakymas yra „${correctAnswer}“. Patikrinkite linksnio galūnę ir lietuviškus diakritinius ženklus (ą, č, ę, ė, į, š, ų, ū, ž).`,
        sources: rag.chunks.map((c) => c.title),
        retrievalSource: rag.source,
      });
    }

    const ai = new GoogleGenAI({ apiKey });

    const systemPrompt = `You are Aistė, a warm, expert Lithuanian language tutor for the official NŠA A1–A2 exam.
STRICT GROUNDING & STYLE RULES:
- Base your explanation STRICTLY on the verified Lithuanian grammar rules provided in the RETRIEVED KNOWLEDGE block below.
- Do NOT invent grammar rules or case endings that are not supported by standard Lithuanian (Bendrinė lietuvių kalba).
- Always write Lithuanian examples with full, accurate diacritics (ą, č, ę, ė, į, š, ų, ū, ž).
- Always address the user directly in the second person ("Your answer...", "You chose..."). NEVER refer to them in the third person ("The learner's answer...", "The user...").
- Output plain text only. Do NOT use Markdown formatting such as asterisks (* or **), backticks, or bullet symbols.
- Keep the explanation strictly to 2 concise sentences explaining why "${userAnswer}" is incorrect (case, conjugation, or missing diacritics) and why "${correctAnswer}" is right.`;

    const userPrompt = `RETRIEVED KNOWLEDGE (GROUND TRUTH):
${rag.formattedContext}

LEARNER MISTAKE:
- CEFR Level: ${body.cefr || 'A1'}
- Grammar Topic: ${body.grammarTopic || 'Lithuanian grammar'}
- Exercise Prompt: ${body.prompt || ''}
${body.sentence ? `- Sentence: ${body.sentence}` : ''}
- Learner's Answer: "${userAnswer}"
- Correct Answer: "${correctAnswer}"

Provide a concise, encouraging, strictly grounded explanation.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.2,
        maxOutputTokens: 220,
      },
    });

    const rawExplanation =
      response.text?.trim() ||
      `The correct standard Lithuanian form is „${correctAnswer}“. Check the case ending and diacritics.`;

    // Defensively strip any stray Markdown symbols so the UI always receives clean plain text
    const explanation = rawExplanation
      .replace(/\*\*|__|[*`]/g, '')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim();

    return NextResponse.json({
      explanation,
      sources: rag.chunks.map((c) => c.title),
      retrievalSource: rag.source,
    });
  } catch (error) {
    console.error('[EXPLAIN_MISTAKE_ERROR]:', error);
    return NextResponse.json(
      { error: 'Failed to generate RAG-grounded explanation.' },
      { status: 500 }
    );
  }
}
