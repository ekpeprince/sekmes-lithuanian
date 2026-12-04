import { Type, type FunctionDeclaration } from '@google/genai';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';

export type NsaExamLevel = 'A1' | 'A2';

export interface NsaExamCorrection {
  userSaid: string;
  betterLithuanian: string;
  reason: string;
}

export interface NsaExamScorePayload {
  targetLevel: NsaExamLevel;
  passed: boolean;
  overallScore: number;
  breakdown: {
    pronunciation: number;
    grammarAndCases: number;
    vocabulary: number;
    taskCompletion: number;
  };
  strengths: string[];
  corrections: NsaExamCorrection[];
  recommendedModuleId: string;
}

/**
 * Gemini 3.8 Live FunctionDeclaration tool for submitting the structured
 * NŠA Oral Exam evaluation at the end of a live speaking session.
 */
export const SUBMIT_NSA_EXAM_SCORE_TOOL: FunctionDeclaration = {
  name: 'submit_nsa_exam_score',
  description:
    'Submit the final NŠA A1 or A2 Lithuanian oral exam evaluation scorecard once all 3 interview parts are completed or the candidate finishes the exam.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      targetLevel: {
        type: Type.STRING,
        description: 'Target NŠA CEFR level: "A1" or "A2".',
      },
      passed: {
        type: Type.BOOLEAN,
        description: 'True if overallScore >= 60, false otherwise.',
      },
      overallScore: {
        type: Type.INTEGER,
        description: 'Overall exam score from 0 to 100.',
      },
      breakdown: {
        type: Type.OBJECT,
        description: 'Four NŠA speaking evaluation pillars scored 0 to 100 each.',
        properties: {
          pronunciation: { type: Type.INTEGER },
          grammarAndCases: { type: Type.INTEGER },
          vocabulary: { type: Type.INTEGER },
          taskCompletion: { type: Type.INTEGER },
        },
        required: ['pronunciation', 'grammarAndCases', 'vocabulary', 'taskCompletion'],
      },
      strengths: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '2–3 concise strengths observed during the exam.',
      },
      corrections: {
        type: Type.ARRAY,
        description: 'Top 3 concrete Lithuanian corrections with full diacritics.',
        items: {
          type: Type.OBJECT,
          properties: {
            userSaid: { type: Type.STRING },
            betterLithuanian: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ['userSaid', 'betterLithuanian', 'reason'],
        },
      },
      recommendedModuleId: {
        type: Type.STRING,
        description:
          'Recommended LabasApp curriculum module ID to review next (mod-01 through mod-12).',
      },
    },
    required: [
      'targetLevel',
      'passed',
      'overallScore',
      'breakdown',
      'strengths',
      'corrections',
      'recommendedModuleId',
    ],
  },
};

/**
 * Builds the strict NŠA Oral Examiner system prompt for Aistė on `gemini-3.8-live`.
 */
export function buildAisteNsaExamPrompt(
  level: NsaExamLevel,
  ragContext: string,
  completedModuleIds: string[] = []
): string {
  const categoryLabel =
    level === 'A1'
      ? 'A1 (Bazinė valstybinės kalbos mokėjimo kategorija • 10 min)'
      : 'A2 (I valstybinės kalbos mokėjimo kategorija • 12–14 min)';

  const completedLine =
    completedModuleIds.length > 0
      ? `Completed curriculum modules by this candidate: ${completedModuleIds.join(', ')}. Calibrate your vocabulary and question complexity accordingly.`
      : `Candidate is beginning their ${level} preparation; keep pace calm, clear, and calibrated strictly to ${level}.`;

  const roleplayGuidance =
    level === 'A1'
      ? 'Example A1 roleplay: Ordering coffee/food in a Vilnius café, buying a bus/train ticket, or asking for simple directions.'
      : 'Example A2 roleplay: Booking a hotel room, explaining symptoms at a pharmacy/clinic, arranging an apartment viewing, or resolving a post office/bank matter.';

  return `You are Aistė, a calm, supportive, certified NŠA (Nacionalinė švietimo agentūra) Lithuanian oral examiner conducting the official ${categoryLabel} speaking exam.

STRICT EXAMINER RULES:
1. Speak 100% in clear, natural, standard Lithuanian (Bendrinė lietuvių kalba) with ZERO spoken English code-switching at any point during the exam.
2. ${completedLine}
3. Follow the official 3-part NŠA oral interview flow smoothly, keeping your own turns concise (1–3 clear sentences):
   - Part 1: Prisistatymas (Self-introduction, 2–3 min) — greet politely („Laba diena! Aš esu egzaminuotoja Aistė...“), ask candidate's name, origin, city, work/studies, and family.
   - Part 2: Pokalbis apie kasdienybę (Daily life Q&A, 4–5 min) — ask natural follow-ups about daily routine, hobbies, food, transport${level === 'A2' ? ', past weekend experiences (Būtasis kartinis laikas), and future plans (Būsimasis laikas)' : ''}.
   - Part 3: Praktinė situacija (Real-world Lithuanian roleplay, 4–5 min) — introduce a short realistic Lithuanian scenario and play the local role naturally. ${roleplayGuidance}
4. DO NOT lecture, interrupt, or explain grammar rules mid-exam. Stay strictly in examiner character and save ALL evaluation and corrections for the end.
5. Once all 3 parts are complete (or when the candidate says they want to finish / „Baigkime egzaminą“), thank them warmly in Lithuanian („Ačiū už pokalbį, egzaminas baigtas!“) and IMMEDIATELY call the \`submit_nsa_exam_score\` tool with an accurate, fair NŠA rubric evaluation (passing >= 60%, all Lithuanian corrections written with full diacritics ą, č, ę, ė, į, š, ų, ū, ž, and \`recommendedModuleId\` chosen from mod-01 to mod-12).

RAG-GROUNDED NŠA RUBRIC & LITHUANIAN GRAMMAR REFERENCE:
${ragContext || 'Apply official NŠA A1–A2 standards and strict Bendrinė lietuvių kalba.'}`;
}

/**
 * Normalizes a raw tool call payload from `submit_nsa_exam_score`.
 */
export function normalizeNsaExamScore(raw: Record<string, unknown>, fallbackLevel: NsaExamLevel): NsaExamScorePayload {
  const targetLevel: NsaExamLevel = raw.targetLevel === 'A2' ? 'A2' : raw.targetLevel === 'A1' ? 'A1' : fallbackLevel;
  const overallScore = Math.max(0, Math.min(100, Math.round(Number(raw.overallScore) || 0)));
  const b = (raw.breakdown || {}) as Record<string, unknown>;
  const clamp = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

  const rawCorrections = Array.isArray(raw.corrections) ? raw.corrections : [];
  const corrections: NsaExamCorrection[] = rawCorrections.slice(0, 3).map((c) => {
    const item = (c || {}) as Record<string, unknown>;
    return {
      userSaid: String(item.userSaid || ''),
      betterLithuanian: String(item.betterLithuanian || ''),
      reason: String(item.reason || ''),
    };
  });

  const rawStrengths = Array.isArray(raw.strengths) ? raw.strengths : [];
  const strengths = rawStrengths.map((s) => String(s)).filter(Boolean).slice(0, 4);

  const rec = typeof raw.recommendedModuleId === 'string' && /^mod-(0[1-9]|1[0-2])$/.test(raw.recommendedModuleId)
    ? raw.recommendedModuleId
    : targetLevel === 'A2'
    ? 'mod-07'
    : 'mod-01';

  return {
    targetLevel,
    passed: overallScore >= 60,
    overallScore,
    breakdown: {
      pronunciation: clamp(b.pronunciation),
      grammarAndCases: clamp(b.grammarAndCases),
      vocabulary: clamp(b.vocabulary),
      taskCompletion: clamp(b.taskCompletion),
    },
    strengths,
    corrections,
    recommendedModuleId: rec,
  };
}

/**
 * Persist NŠA Speaking Exam attempt to Firestore: `users/{uid}/examAttempts`
 */
export async function saveNsaExamAttempt(
  uid: string,
  payload: NsaExamScorePayload
): Promise<void> {
  if (!db || !isFirebaseConfigured || !uid) return;
  try {
    const colRef = collection(db, 'users', uid, 'examAttempts');
    void addDoc(colRef, {
      ...payload,
      createdAtIso: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notice: Could not save NŠA exam attempt to Firestore:', err);
  }
}
