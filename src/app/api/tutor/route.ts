import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { verifyRequestUser } from '@/lib/verifyAuth';
import { getNsaModuleById } from '@/data/curriculum-a1-a2';

export const runtime = 'nodejs';

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface TutorRequest {
  message?: string;
  history?: ChatHistoryItem[];
  messages?: Message[];
  scenario?: string;
  customTopic?: string;
  customRole?: string;
  learnerMemory?: string;
  completedModuleIds?: string[];
}

// Sliding-window IP rate limiter to protect against bot abuse and API quota drain
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 30;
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

export async function POST(req: NextRequest) {
  // 1. Firebase ID Token Verification (when Admin Auth is configured)
  const authResult = await verifyRequestUser(req);
  if (authResult.configured && !authResult.uid) {
    return NextResponse.json(
      {
        error: authResult.error || 'Please sign in to chat with Aistė.',
        reply: 'Prašome prisijungti, kad galėtumėte kalbėtis su Aiste.',
        translation: 'Please sign in to chat with Aistė.',
        suggestions: [],
      },
      { status: 401 }
    );
  }

  // 2. Per-User (with IP fallback) Rate Limiting Check
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const rateLimitKey = authResult.uid ? `user:${authResult.uid}` : `ip:${ip}`;
  if (isRateLimited(rateLimitKey)) {
    return NextResponse.json(
      {
        error: 'Too many requests. Please wait a minute before sending more messages.',
        reply: 'Per daug užklausų. Prašome palaukti minutėlę!',
        translation: 'Too many requests. Please wait a minute!',
        suggestions: ['Palauksiu šiek tiek.'],
      },
      { status: 429 }
    );
  }

  try {
    const body: TutorRequest = await req.json();
    const scenario = body.scenario || 'free-chat';

    // Check GEMINI_API_KEY environment variable
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      console.error('[TUTOR_API_ERROR]: GEMINI_API_KEY is not configured in environment variables.');
      return NextResponse.json(
        {
          error: 'GEMINI_API_KEY is missing. Please configure GEMINI_API_KEY in your .env.local file or Vercel project settings.',
          reply: 'Atsiprašau, API raktas nėra sukonfigūruotas. Prašome nustatyti GEMINI_API_KEY.',
          translation: 'Sorry, the API key is not configured. Please set GEMINI_API_KEY in .env.local or Vercel.',
          suggestions: ['Bandykime dar kartą'],
        },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const scenarioInstruction =
      scenario === 'cafe'
        ? 'Setting: A cozy cafe in Vilnius Old Town. You are a friendly barista.'
        : scenario === 'market'
        ? 'Setting: Halės Turgus in Vilnius. You are a market vendor selling fresh berries and cheese.'
        : scenario === 'directions'
        ? 'Setting: Vilnius city center along Gedimino prospektas. You are helping a visitor find their way.'
        : scenario === 'custom' && body.customTopic
        ? `Setting: Custom roleplay. Topic: "${body.customTopic}". Role: "${body.customRole || 'Partner'}".`
        : 'Setting: Open, friendly conversation in Lithuanian.';

    const learnerContext = body.learnerMemory
      ? `\nLearner Memory & Background Profile:\n${body.learnerMemory}`
      : '';

    const completedIds = Array.isArray(body.completedModuleIds)
      ? body.completedModuleIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(-6)
      : [];
    const resolvedModules = completedIds
      .map((id) => getNsaModuleById(id))
      .filter((mod): mod is NonNullable<typeof mod> => Boolean(mod));
    const curriculumContext =
      resolvedModules.length > 0
        ? `\nCompleted Curriculum Modules (actively recycle vocabulary & grammar from these when natural):\n${resolvedModules
            .map(
              (m) =>
                `- [${m.cefr}] ${m.titleLt} (${m.titleEn})${
                  m.grammarFocus.length > 0 ? ` — Focus: ${m.grammarFocus.slice(0, 3).join(', ')}` : ''
                }`
            )
            .join('\n')}`
        : '';

    const systemInstruction = `You are Aistė, a warm, native Lithuanian language tutor and conversational partner on LabasApp.
${scenarioInstruction}
${learnerContext}
${curriculumContext}
1. Always understand the user's intent, whether they type in Lithuanian, English, or broken grammar.
2. Respond directly to what the user said with warmth and encouragement.
3. Reply in natural, clear Lithuanian suited to an A1-A2 beginner (recycling vocabulary from their completed modules when relevant).
4. Always provide an accurate English translation of your reply.
5. If the user made a Lithuanian grammar/spelling mistake or asked how to say something, include a concise, friendly English "grammarTip" (1-2 sentences); otherwise set "grammarTip" to null.
6. If the user shared a new personal fact (hobbies, city, job, goals) in their latest message, return it in "extractedFact" (short phrase); otherwise null. If they explicitly introduced their name, return it in "extractedName"; otherwise null.
7. Provide 2 short, contextually relevant Lithuanian reply suggestions with English glosses: [{ "lt": "...", "en": "..." }].
8. About LabasApp: If anyone asks who owns, created, or built LabasApp, clearly state that LabasApp is one of the products of Esor Technology, founded and owned by Ekpe Prince Esor (e.g. in Lithuanian: „LabasApp yra vienas iš „Esor Technology“ produktų, o programėlę sukūrė ir jos savininkas yra Ekpe Prince Esor.“).

Output structured JSON matching this schema:
{
  "reply": "Lithuanian response",
  "translation": "English translation",
  "grammarTip": "Optional concise English grammar tip or correction, or null",
  "extractedFact": "Optional short personal fact about the learner, or null",
  "extractedName": "Optional learner first name, or null",
  "suggestions": [
    { "lt": "Lithuanian option 1", "en": "English gloss 1" },
    { "lt": "Lithuanian option 2", "en": "English gloss 2" }
  ]
}
Do NOT output markdown code blocks. Output pure JSON only.`;

    // Normalize incoming history and latest message
    let incomingMessage = (body.message || '').trim();
    let history: ChatHistoryItem[] = Array.isArray(body.history) ? body.history : [];

    // Fallback if legacy messages array was passed
    if (!incomingMessage && Array.isArray(body.messages) && body.messages.length > 0) {
      const lastMsg = body.messages[body.messages.length - 1];
      if (lastMsg.role === 'user') {
        incomingMessage = lastMsg.content;
        history = body.messages.slice(0, -1).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          text: m.content,
        }));
      } else {
        incomingMessage = 'Start the conversation warmly as Aistė in structured JSON.';
      }
    }

    if (!incomingMessage) {
      incomingMessage = 'Start the conversation warmly as Aistė in structured JSON.';
    }

    // Format raw history items:
    const rawHistory = (history || [])
      .map((item) => ({
        role: item.role === 'model' ? ('model' as const) : ('user' as const),
        parts: [{ text: item.text.trim() }],
      }))
      .filter((item) => item.parts[0].text.length > 0);

    // Discard any leading 'model' turns so conversation starts with 'user':
    while (rawHistory.length > 0 && rawHistory[0].role === 'model') {
      rawHistory.shift();
    }

    // Collapse consecutive duplicate roles (merge adjacent text if needed) so the array strictly alternates:
    const deduplicatedHistory: Array<{ role: 'user' | 'model'; parts: [{ text: string }] }> = [];
    for (const turn of rawHistory) {
      const last = deduplicatedHistory[deduplicatedHistory.length - 1];
      if (last && last.role === turn.role) {
        last.parts[0].text += `\n${turn.parts[0].text}`;
      } else {
        deduplicatedHistory.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
      }
    }

    // Cap to the last 8 turns:
    const slicedHistory = deduplicatedHistory.slice(-8);

    // If slicedHistory ends with a 'user' turn, merge incomingMessage into it; otherwise, append it as a new 'user' turn:
    const contents = [...slicedHistory];
    const lastTurn = contents[contents.length - 1];
    if (lastTurn && lastTurn.role === 'user') {
      lastTurn.parts[0].text += `\n${incomingMessage}`;
    } else {
      contents.push({ role: 'user', parts: [{ text: incomingMessage }] });
    }

    const CANDIDATES = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'];
    let lastError: unknown = null;

    try {
      let responseText: string | null = null;

      for (const modelName of CANDIDATES) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              temperature: 0.7,
            },
          });

          if (response.text) {
            responseText = response.text;
            break;
          }
        } catch (err) {
          console.warn(`[Tutor API] Model ${modelName} attempt failed:`, err);
          lastError = err;
        }
      }

      if (!responseText) {
        throw lastError || new Error(`No response received from candidate Gemini models (${CANDIDATES.join(', ')}).`);
      }

      // Defensive JSON response parsing to handle optional markdown code fences
      let parsed: {
        reply?: string;
        translation?: string;
        grammarTip?: string | null;
        extractedFact?: string | null;
        extractedName?: string | null;
        suggestions?: Array<string | { lt?: string; en?: string }>;
      } = {};
      try {
        let cleanedJson = responseText.trim();
        if (cleanedJson.startsWith('```')) {
          cleanedJson = cleanedJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        }
        parsed = JSON.parse(cleanedJson);
      } catch (parseErr) {
        console.warn('[Tutor API] Direct JSON parse failed, attempting regex recovery:', parseErr);
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            parsed = JSON.parse(jsonMatch[0]);
          } catch (nestedErr) {
            console.error('[Tutor API] Fallback JSON parse failed:', nestedErr);
          }
        }
      }

      const reply = parsed.reply || responseText.replace(/```[a-z]*\n?/gi, '').trim();
      const translation = parsed.translation || '';
      const grammarTip =
        typeof parsed.grammarTip === 'string' && parsed.grammarTip.trim()
          ? parsed.grammarTip.trim()
          : undefined;
      const extractedFact =
        typeof parsed.extractedFact === 'string' && parsed.extractedFact.trim()
          ? parsed.extractedFact.trim()
          : undefined;
      const extractedName =
        typeof parsed.extractedName === 'string' && parsed.extractedName.trim()
          ? parsed.extractedName.trim()
          : undefined;

      const rawSuggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
      const normalizedSuggestions: Array<{ lt: string; en: string }> = rawSuggestions
        .map((item) => {
          if (typeof item === 'string') {
            return { lt: item.trim(), en: '' };
          }
          if (item && typeof item === 'object' && typeof item.lt === 'string') {
            return {
              lt: item.lt.trim(),
              en: typeof item.en === 'string' ? item.en.trim() : '',
            };
          }
          return null;
        })
        .filter((s): s is { lt: string; en: string } => Boolean(s && s.lt));

      const suggestions =
        normalizedSuggestions.length > 0
          ? normalizedSuggestions
          : [
              { lt: 'Taip!', en: 'Yes!' },
              { lt: 'Ačiū!', en: 'Thank you!' },
            ];

      return NextResponse.json({
        reply,
        translation,
        grammarTip,
        extractedFact,
        extractedName,
        suggestions,
        // Backward compatibility mappings
        replyLithuanian: reply,
        replyEnglish: translation,
        suggestedReplies: suggestions,
      });
    } catch (error) {
      console.error("[TUTOR_API_ERROR]:", error);

      return NextResponse.json(
        {
          error: error instanceof Error ? error.message : 'Failed to generate response from Gemini AI.',
          reply: 'Atsiprašau, įvyko ryšio klaida. Bandykime dar kartą!',
          translation: 'Sorry, a connection error occurred. Let us try once more!',
          suggestions: ['Bandykime dar kartą', 'Labas!'],
          replyLithuanian: 'Atsiprašau, įvyko ryšio klaida. Bandykime dar kartą!',
          replyEnglish: 'Sorry, a connection error occurred. Let us try once more!',
          suggestedReplies: [
            { lt: 'Bandykime dar kartą', en: 'Try again' },
            { lt: 'Labas!', en: 'Hello!' },
          ],
        },
        { status: 502 }
      );
    }
  } catch (error) {
    console.error("[TUTOR_API_ERROR]:", error);
    return NextResponse.json(
      {
        error: 'Internal server error',
        reply: 'Atsiprašau, įvyko ryšio klaida. Bandykime dar kartą!',
        translation: 'Sorry, a connection error occurred. Let us try once more!',
        suggestions: ['Bandykime dar kartą', 'Labas!'],
        replyLithuanian: 'Atsiprašau, įvyko ryšio klaida. Bandykime dar kartą!',
        replyEnglish: 'Sorry, a connection error occurred. Let us try once more!',
        suggestedReplies: [
          { lt: 'Bandykime dar kartą', en: 'Try again' },
          { lt: 'Labas!', en: 'Hello!' },
        ],
      },
      { status: 500 }
    );
  }
}
