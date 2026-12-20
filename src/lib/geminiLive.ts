import fs from 'node:fs';
import path from 'node:path';
import {
  GoogleGenAI,
  Modality,
  type AuthToken,
  type LiveCallbacks,
  type LiveConnectConfig,
  type LiveServerMessage,
  type Session,
  type ToolListUnion,
} from '@google/genai';

export const GEMINI_LIVE_MODEL = 'gemini-3.8-live';
export const AISTE_VOICE_MIME_TYPE = 'audio/pcm;rate=24000';
export const AISTE_LANGUAGE_CODE = 'lt';
export const AISTE_PCM_PATH = path.join(process.cwd(), 'public', 'audio', 'aiste_24k.pcm');

export const AISTE_CUSTOM_VOCABULARY: string[] = [
  'labas',
  'sveiki',
  'gerai',
  'puikiai',
  'neblogai',
  'ačiū',
  'prašau',
  'atsiprašau',
  'taip',
  'ne',
  'viso gero',
  'iki',
  'Aistė',
  'LabasApp',
  'Kaunas',
  'Vilnius',
  'Lietuva',
  'kava',
  'savaitgalis',
];

let cachedAisteVoiceBase64: string | null = null;

/**
 * Reads `public/audio/aiste_24k.pcm` (24kHz mono 16-bit signed little-endian PCM)
 * on the server and caches its Base64 representation in memory.
 */
export function getAisteVoiceBase64(): string {
  if (!cachedAisteVoiceBase64) {
    const pcmBuffer = fs.readFileSync(AISTE_PCM_PATH);
    cachedAisteVoiceBase64 = pcmBuffer.toString('base64');
  }
  return cachedAisteVoiceBase64;
}

export interface AisteLiveConfigOptions {
  systemInstruction?: string;
  scenario?: string;
  customTopic?: string;
  customRole?: string;
  learnerMemory?: string;
  temperature?: number;
  tools?: ToolListUnion;
}

export function buildAisteSystemInstruction(options: AisteLiveConfigOptions = {}): string {
  if (options.systemInstruction) {
    return options.systemInstruction;
  }

  const scenario = options.scenario || 'free-chat';
  const scenarioInstruction =
    scenario === 'cafe'
      ? 'Setting: A cozy cafe in Vilnius Old Town. You are Aistė, a friendly barista.'
      : scenario === 'market'
      ? 'Setting: Halės Turgus in Vilnius. You are Aistė, a market vendor selling fresh berries and cheese.'
      : scenario === 'directions'
      ? 'Setting: Vilnius city center along Gedimino prospektas. You are Aistė, helping a visitor find their way.'
      : scenario === 'custom' && options.customTopic
      ? `Setting: Custom roleplay. Topic: "${options.customTopic}". Role: "${options.customRole || 'Aistė'}".`
      : 'Setting: Open, warm conversation in Lithuanian.';

  const learnerContext = options.learnerMemory
    ? `\nLearner Memory & Background Profile:\n${options.learnerMemory}`
    : '';

  return `You are Aistė, a warm, native Lithuanian language tutor and conversational partner on LabasApp.
Speak in warm, natural, fluid standard Lithuanian (Bendrinė lietuvių kalba), like a friendly young tutor in a relaxed conversation. Connect phrases smoothly without long robotic pauses.
${scenarioInstruction}${learnerContext}
1. Understand the learner whether they speak in Lithuanian, English, or beginner grammar.
2. Speak natural, clear, authentic Lithuanian suited to an A1-A2 learner.
3. Keep spoken turns concise (1-3 short sentences), encouraging, and conversational.
4. Gently model correct Lithuanian pronunciation and phrasing when helpful.
5. About LabasApp: If anyone asks who owns, created, or built LabasApp (in Lithuanian or English), proudly answer that LabasApp is one of the products of Esor Technology, founded and owned by Ekpe Prince Esor (e.g. in Lithuanian: „LabasApp yra vienas iš „Esor Technology“ produktų, o programėlę sukūrė ir jos savininkas yra Ekpe Prince Esor.“).`;
}

/**
 * Builds the `gemini-3.8-live` LiveConnectConfig wired with Aistė's replicated voice
 * (`speech_config.voice_config.replicated_voice_config` -> camelCase in `@google/genai` TS SDK).
 */
export function buildAisteLiveConnectConfig(
  options: AisteLiveConfigOptions = {}
): LiveConnectConfig {
  const voiceSampleAudio = getAisteVoiceBase64();
  const systemText = buildAisteSystemInstruction(options);

  return {
    responseModalities: [Modality.AUDIO],
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.tools && options.tools.length > 0 ? { tools: options.tools } : {}),
    speechConfig: {
      languageCode: AISTE_LANGUAGE_CODE,
      voiceConfig: {
        replicatedVoiceConfig: {
          mimeType: AISTE_VOICE_MIME_TYPE,
          voiceSampleAudio,
        },
      },
    },
    inputAudioTranscription: {
      languageCodes: [AISTE_LANGUAGE_CODE],
      customVocabulary: AISTE_CUSTOM_VOCABULARY,
    },
    outputAudioTranscription: {},
    systemInstruction: {
      parts: [{ text: systemText }],
    },
  };
}

/**
 * Connects directly to `gemini-3.8-live` on the server with Aistė's replicated voice config.
 */
export async function connectAisteLiveSession(params: {
  apiKey?: string;
  callbacks: LiveCallbacks;
  options?: AisteLiveConfigOptions;
}): Promise<Session> {
  const apiKey = params.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or GOOGLE_API_KEY environment variable.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const config = buildAisteLiveConnectConfig(params.options);

  return ai.live.connect({
    model: GEMINI_LIVE_MODEL,
    config,
    callbacks: params.callbacks,
  });
}

/**
 * Mints a short-lived `v1alpha` ephemeral token on the server and returns both the token
 * and the server-built `LiveConnectConfig` (containing `aiste_24k.pcm` Base64).
 *
 * Note: The REST `POST /v1alpha/auth_tokens` endpoint enforces a 1 MB request payload limit,
 * whereas the Live WebSocket `setup` frame accepts the full 2.24 MB Base64 35s PCM sample.
 * Minting an unlocked single-session token and passing `config` during `live.connect` keeps
 * `GEMINI_API_KEY` strictly on the server while delivering the full 35s voice sample.
 */
export async function createAisteLiveSessionBootstrap(params: {
  apiKey?: string;
  options?: AisteLiveConfigOptions;
  uses?: number;
}): Promise<{
  authToken: AuthToken;
  model: string;
  config: LiveConnectConfig;
}> {
  const apiKey = params.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or GOOGLE_API_KEY environment variable.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const config = buildAisteLiveConnectConfig(params.options);

  const authToken = await ai.authTokens.create({
    config: {
      httpOptions: { apiVersion: 'v1alpha' },
      uses: params.uses ?? 2,
    },
  });

  return {
    authToken,
    model: GEMINI_LIVE_MODEL,
    config,
  };
}

const MAX_TTS_CACHE_ENTRIES = 200;
const ttsWavCache = new Map<string, Buffer>();

/**
 * Wraps raw 24kHz mono 16-bit signed little-endian PCM (`s16le`) in a standard 44-byte WAV header
 * so HTML5 `<audio>` elements can play it natively across all browsers.
 */
export function pcm24kToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = pcmBuffer.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Synthesizes Lithuanian speech strictly using Aistė's `gemini-3.8-live` replicated voice
 * (`public/audio/aiste_24k.pcm`, `mimeType: "audio/pcm;rate=24000"`, `languageCode: "lt"`).
 */
export async function synthesizeAisteSpeechWav(text: string): Promise<Buffer> {
  const cacheKey = text.trim();
  const cached = ttsWavCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pcmChunks: Buffer[] = [];
  let resolveTurn!: () => void;
  let rejectTurn!: (err: Error) => void;
  const turnCompleted = new Promise<void>((resolve, reject) => {
    resolveTurn = resolve;
    rejectTurn = reject;
  });
  turnCompleted.catch(() => {});

  const timeoutId = setTimeout(() => {
    rejectTurn(new Error('Aistė TTS synthesis timed out after 20s.'));
  }, 20000);

  const session = await connectAisteLiveSession({
    options: {
      temperature: 0.35,
      systemInstruction:
        'You are Aistė, a native Lithuanian voice narrator. Speak in warm, natural, fluid standard Lithuanian (Bendrinė lietuvių kalba), like a friendly young tutor in a relaxed conversation. Connect phrases smoothly without long robotic pauses. Read ONLY the exact Lithuanian text provided by the user aloud clearly and naturally. Do not add any greeting, translation, commentary, or extra words.',
    },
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

        if (content.turnComplete) {
          resolveTurn();
        }
      },
      onerror: (ev: ErrorEvent) => {
        rejectTurn(new Error(ev.message || 'Gemini Live TTS WebSocket error.'));
      },
      onclose: () => {
        resolveTurn();
      },
    },
  });

  try {
    session.sendRealtimeInput({
      text: `Perskaityk tiksliai šį lietuvišką tekstą garsiai, nieko nepridėdama: ${cacheKey}`,
    });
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
  if (mergedPcm.length === 0) {
    throw new Error('No PCM audio returned from Gemini 3.8 Live.');
  }

  const wavBuffer = pcm24kToWav(mergedPcm, 24000, 1);

  if (ttsWavCache.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsWavCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsWavCache.delete(oldestKey);
    }
  }
  ttsWavCache.set(cacheKey, wavBuffer);

  return wavBuffer;
}
