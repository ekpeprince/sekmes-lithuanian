import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { retrieveLithuanianContext } from '@/lib/rag/retrieve-lithuanian-context';
import type { RagCefrLevel } from '@/data/lithuanian-rag-corpus';

export const runtime = 'nodejs';

interface GradeWritingRequest {
  cefr: RagCefrLevel;
  promptTitle: string;
  promptInstructions: string;
  bulletPoints: string[];
  minWords?: number;
  maxWords?: number;
  submission: string;
}

export async function POST(req: NextRequest) {
  try {
    const body: GradeWritingRequest = await req.json();
    const submission = (body.submission || '').trim();

    if (!submission || submission.length < 10) {
      return NextResponse.json(
        { error: 'Please write your Lithuanian response before grading.' },
        { status: 400 }
      );
    }

    const cefr: RagCefrLevel = body.cefr === 'A2' ? 'A2' : 'A1';
    const wordCount = submission.split(/\s+/).filter(Boolean).length;

    // Retrieve both the NŠA Writing rubric and matching Lithuanian grammar/case rules
    const [rubricRag, grammarRag] = await Promise.all([
      retrieveLithuanianContext({
        query: `NŠA ${cefr} writing grading rubric 50-80 words bullet points diacritics`,
        category: 'nsa_rubric',
        topK: 2,
      }),
      retrieveLithuanianContext({
        query: `${body.promptTitle} ${submission.slice(0, 350)}`,
        cefr,
        topK: 3,
      }),
    ]);

    const combinedContext = [rubricRag.formattedContext, grammarRag.formattedContext]
      .filter(Boolean)
      .join('\n\n===\n\n');

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured.' },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const systemInstruction = `You are a certified Lithuanian NŠA (Nacionalinė švietimo agentūra) Writing Examiner.
Grade the learner's ${cefr} writing submission strictly using the RETRIEVED NŠA RUBRIC AND GRAMMAR RULES below.
Rules:
1. Enforce strict standard Lithuanian (Bendrinė lietuvių kalba) with full diacritics (ą, č, ę, ė, į, š, ų, ū, ž).
2. Flag EVERY missing diacritic, wrong noun case, verb conjugation mistake, or missed bullet point accurately.
3. Score out of 100 total:
   - taskCompletion (0-30): all bullet points answered & target word count (${body.minWords ?? 50}–${body.maxWords ?? 80} words; actual: ${wordCount}).
   - structure (0-20): greeting, connectors (nes, todėl, bet, kad), sign-off.
   - grammarAndCases (0-30): case endings, verb tenses, reflexive prefix placement.
   - orthographyAndDiacritics (0-20): accurate Lithuanian diacritics and spelling.
4. Provide a natural, clean corrected version in Bendrinė lietuvių kalba matching the learner's intended meaning.`;

    const prompt = `RETRIEVED NŠA RUBRIC & GRAMMAR GROUND TRUTH:
${combinedContext}

WRITING TASK (${cefr}):
Title: ${body.promptTitle}
Instructions: ${body.promptInstructions}
Required Bullet Points:
${(body.bulletPoints || []).map((b, i) => `${i + 1}. ${b}`).join('\n')}

LEARNER SUBMISSION (${wordCount} words):
"""
${submission}
"""`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.INTEGER },
            passed: { type: Type.BOOLEAN },
            breakdown: {
              type: Type.OBJECT,
              properties: {
                taskCompletion: { type: Type.INTEGER },
                structure: { type: Type.INTEGER },
                grammarAndCases: { type: Type.INTEGER },
                orthographyAndDiacritics: { type: Type.INTEGER },
              },
              required: [
                'taskCompletion',
                'structure',
                'grammarAndCases',
                'orthographyAndDiacritics',
              ],
            },
            errors: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  correction: { type: Type.STRING },
                  type: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['original', 'correction', 'type', 'reason'],
              },
            },
            correctedLithuanian: { type: Type.STRING },
            examinerNote: { type: Type.STRING },
          },
          required: [
            'overallScore',
            'passed',
            'breakdown',
            'errors',
            'correctedLithuanian',
            'examinerNote',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    const overallScore = Math.max(0, Math.min(100, Number(parsed.overallScore) || 0));

    return NextResponse.json({
      ...parsed,
      overallScore,
      passed: overallScore >= 60,
      wordCount,
      sources: [
        ...rubricRag.chunks.map((c) => c.title),
        ...grammarRag.chunks.map((c) => c.title),
      ],
    });
  } catch (error) {
    console.error('[GRADE_WRITING_ERROR]:', error);
    return NextResponse.json(
      { error: 'Failed to grade writing submission.' },
      { status: 500 }
    );
  }
}
