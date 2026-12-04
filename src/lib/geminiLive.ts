import fs from 'node:fs';
import path from 'node:path';
import {
  GoogleGenAI,
  Modality,
  type AuthToken,
  type LiveCallbacks,
  type LiveConnectConfig,
  type Session,
} from '@google/genai';

export const GEMINI_LIVE_MODEL = 'gemini-3.8-live';
export const AISTE_VOICE_MIME_TYPE = 'audio/pcm;rate=24000';
export const AISTE_LANGUAGE_CODE = 'lt';
export const AISTE_PCM_PATH = path.join(process.cwd(), 'public', 'audio', 'aiste_24k.pcm');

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

  return `You are Aistė, a warm, native Lithuanian language tutor and conversational partner.
${scenarioInstruction}${learnerContext}
1. Understand the learner whether they speak in Lithuanian, English, or beginner grammar.
2. Speak natural, clear, authentic Lithuanian suited to an A1-A2 learner.
3. Keep spoken turns concise (1-3 short sentences), encouraging, and conversational.
4. Gently model correct Lithuanian pronunciation and phrasing when helpful.`;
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
    speechConfig: {
      languageCode: AISTE_LANGUAGE_CODE,
      voiceConfig: {
        replicatedVoiceConfig: {
          mimeType: AISTE_VOICE_MIME_TYPE,
          voiceSampleAudio,
        },
      },
    },
    inputAudioTranscription: {},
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
