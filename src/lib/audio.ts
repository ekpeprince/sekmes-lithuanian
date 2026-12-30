import { haptics } from './haptics';
import { logEvent } from './telemetry';
import { auth } from './firebase';

// Web Audio API Synthesizer & Speech Synthesis for Lithuanian pronunciation

class SoundManager {
  private ctx: AudioContext | null = null;
  private soundEnabled: boolean = true;
  private currentObjectUrl: string | null = null;
  private speakSeq: number = 0;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setSoundEnabled(enabled: boolean) {
    this.soundEnabled = enabled;
  }

  public isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  // Play crisp, cheerful success arpeggio (C5 -> E5 -> G5 -> C6)
  public playSuccess() {
    haptics.success();
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      const startTime = ctx.currentTime;

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime + idx * 0.08);

        gain.gain.setValueAtTime(0.001, startTime + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.25, startTime + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + idx * 0.08 + 0.25);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime + idx * 0.08);
        osc.stop(startTime + idx * 0.08 + 0.28);
      });
    } catch {
      // AudioContext could be prevented by autoplay policy
    }
  }

  // Play soft, gentle error thud (F3 -> C3)
  public playError() {
    haptics.error();
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const startTime = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(174.61, startTime); // F3
      osc.frequency.exponentialRampToValueAtTime(130.81, startTime + 0.25); // C3

      gain.gain.setValueAtTime(0.2, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.32);
    } catch {
      // Ignore audio error
    }
  }

  // Aliases for quiz/battle correctness
  public playCorrect() {
    this.playSuccess();
  }

  public playWrong() {
    this.playError();
  }

  // UI button pop/click sound
  public playClick() {
    haptics.tap();
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.04);

      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    } catch {
      // Ignore
    }
  }

  // Level complete fanfare
  public playLevelComplete() {
    haptics.victory();
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      // Happy fanfare chords
      const melody = [
        { freq: 523.25, time: 0.00, dur: 0.15 }, // C5
        { freq: 659.25, time: 0.14, dur: 0.15 }, // E5
        { freq: 783.99, time: 0.28, dur: 0.18 }, // G5
        { freq: 1046.50, time: 0.44, dur: 0.45 }, // C6
      ];

      const base = ctx.currentTime;
      melody.forEach(item => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(item.freq, base + item.time);

        gain.gain.setValueAtTime(0.001, base + item.time);
        gain.gain.exponentialRampToValueAtTime(0.3, base + item.time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, base + item.time + item.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(base + item.time);
        osc.stop(base + item.time + item.dur + 0.02);
      });
    } catch {
      // Ignore
    }
  }

  private currentAudio: HTMLAudioElement | null = null;
  private voiceGender: 'female' | 'male' = 'female';

  public setVoiceGender(gender: 'female' | 'male') {
    this.voiceGender = gender;
  }

  public getVoiceGender(): 'female' | 'male' {
    return this.voiceGender;
  }

  // Pronounce Lithuanian text exclusively using Aistė's Gemini 3.8 Flash Lite TTS (/api/tts)
  public speak(
    text: string,
    optionsOrOnEnd?: { slow?: boolean; onEnd?: () => void } | (() => void)
  ) {
    if (typeof window === 'undefined') return;
    const cleanText = text.replace(/[_]/g, '').trim();

    let onEnd: (() => void) | undefined;

    if (typeof optionsOrOnEnd === 'function') {
      onEnd = optionsOrOnEnd;
    } else if (optionsOrOnEnd && typeof optionsOrOnEnd === 'object') {
      onEnd = optionsOrOnEnd.onEnd;
    }

    if (!cleanText) {
      if (onEnd) onEnd();
      return;
    }

    // Stop any previous speech playback
    this.speakSeq += 1;
    const seq = this.speakSeq;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }

    const isSlow = typeof optionsOrOnEnd === 'object' && Boolean(optionsOrOnEnd?.slow);
    const voiceParam = this.voiceGender !== 'female' ? this.voiceGender : undefined;

    void fetchCachedTtsBlob(cleanText, { voice: voiceParam })
      .then((blob) => {
        if (seq !== this.speakSeq) return;
        const objectUrl = URL.createObjectURL(blob);
        this.currentObjectUrl = objectUrl;
        const audio = new Audio(objectUrl);
        audio.preservesPitch = true;
        (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
        audio.playbackRate = isSlow ? 0.8 : 1.1;
        this.currentAudio = audio;

        const cleanup = () => {
          if (this.currentObjectUrl === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            this.currentObjectUrl = null;
          } else {
            URL.revokeObjectURL(objectUrl);
          }
          if (this.currentAudio === audio) {
            this.currentAudio = null;
          }
        };

        audio.onended = () => {
          cleanup();
          if (onEnd) onEnd();
        };

        audio.onerror = (e) => {
          console.error('Audio playback error:', e);
          cleanup();
          if (onEnd) onEnd();
        };

        audio.play().catch((err) => {
          console.error('Audio play failed:', err);
          cleanup();
          if (onEnd) onEnd();
        });
      })
      .catch((err) => {
        console.error('Audio fetch failed:', err);
        if (seq === this.speakSeq && onEnd) onEnd();
      });
  }
}

export const TTS_AUDIO_CACHE_NAME = 'sekmes-audio-aiste-v1';
const MAX_MEMORY_TTS_BLOBS = 100;
const ttsMemoryCache = new Map<string, Blob>();
const ttsInFlightRequests = new Map<string, Promise<Blob>>();

const TTS_METRIC_FLUSH_INTERVAL = 10;
const ttsMetrics = {
  memoryHits: 0,
  cacheApiHits: 0,
  dedupedHits: 0,
  networkHits: 0,
  networkErrors: 0,
  totalPlays: 0,
};
let ttsVisibilityListenerBound = false;

function flushTtsMetrics(): void {
  const total =
    ttsMetrics.memoryHits +
    ttsMetrics.cacheApiHits +
    ttsMetrics.dedupedHits +
    ttsMetrics.networkHits +
    ttsMetrics.networkErrors;
  if (total === 0) return;

  const snapshot = {
    memoryHits: ttsMetrics.memoryHits,
    cacheApiHits: ttsMetrics.cacheApiHits,
    dedupedHits: ttsMetrics.dedupedHits,
    networkHits: ttsMetrics.networkHits,
    networkErrors: ttsMetrics.networkErrors,
    totalPlays: ttsMetrics.totalPlays,
  };

  ttsMetrics.memoryHits = 0;
  ttsMetrics.cacheApiHits = 0;
  ttsMetrics.dedupedHits = 0;
  ttsMetrics.networkHits = 0;
  ttsMetrics.networkErrors = 0;
  ttsMetrics.totalPlays = 0;

  void logEvent({
    eventType: 'TTS_CACHE_METRIC',
    metadata: snapshot,
  });
}

function recordTtsMetric(
  kind: 'memoryHits' | 'cacheApiHits' | 'dedupedHits' | 'networkHits' | 'networkErrors'
): void {
  if (typeof window === 'undefined') return;
  if (!ttsVisibilityListenerBound && typeof document !== 'undefined') {
    ttsVisibilityListenerBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushTtsMetrics();
      }
    });
  }

  ttsMetrics[kind] += 1;
  ttsMetrics.totalPlays += 1;

  if (ttsMetrics.totalPlays >= TTS_METRIC_FLUSH_INTERVAL) {
    flushTtsMetrics();
  }
}

export interface TtsCacheOptions {
  voice?: string;
  speed?: string | number;
  signal?: AbortSignal;
}

export function buildTtsCacheUrl(
  text: string,
  options?: Pick<TtsCacheOptions, 'voice' | 'speed'>
): string {
  const cleanText = text.trim();
  let url = `/api/tts?text=${encodeURIComponent(cleanText)}&v=6`;
  const voice = options?.voice?.trim();
  if (voice && voice !== 'default' && voice !== 'female') {
    url += `&voice=${encodeURIComponent(voice)}`;
  }
  const speed = options?.speed;
  if (
    speed !== undefined &&
    speed !== null &&
    speed !== '' &&
    speed !== 'normal' &&
    speed !== 1 &&
    speed !== 1.1
  ) {
    url += `&speed=${encodeURIComponent(String(speed))}`;
  }
  return url;
}

function storeMemoryTtsBlob(key: string, blob: Blob): void {
  if (ttsMemoryCache.size >= MAX_MEMORY_TTS_BLOBS) {
    const oldestKey = ttsMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsMemoryCache.delete(oldestKey);
    }
  }
  ttsMemoryCache.set(key, blob);
}

export async function fetchCachedTtsBlob(
  text: string,
  options?: TtsCacheOptions
): Promise<Blob> {
  const cacheUrl = buildTtsCacheUrl(text, options);

  // 1. Instant in-memory cache hit
  const memHit = ttsMemoryCache.get(cacheUrl);
  if (memHit) {
    recordTtsMetric('memoryHits');
    return memHit;
  }

  // 2. Persistent Cache API hit (aligned with offlineAudio.ts)
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(TTS_AUDIO_CACHE_NAME);
      const cachedResp = await cache.match(cacheUrl);
      if (cachedResp && cachedResp.status === 200) {
        const contentType = cachedResp.headers.get('content-type') || '';
        if (contentType.startsWith('audio/')) {
          const blob = await cachedResp.blob();
          storeMemoryTtsBlob(cacheUrl, blob);
          recordTtsMetric('cacheApiHits');
          return blob;
        }
      }
    } catch {
      // Cache API unavailable or blocked; continue to network
    }
  }

  // 3. In-flight deduplication for concurrent taps on the same clip
  const existing = ttsInFlightRequests.get(cacheUrl);
  if (existing) {
    recordTtsMetric('dedupedHits');
    return existing;
  }

  const requestPromise = (async (): Promise<Blob> => {
    try {
      const headers: Record<string, string> = {};
      if (auth?.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Proceed without header; server enforces auth if configured
        }
      }

      const res = await fetch(cacheUrl, {
        method: 'GET',
        headers,
        signal: options?.signal,
      });

      if (!res.ok || res.status !== 200) {
        throw new Error(`TTS request failed with HTTP ${res.status}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.startsWith('audio/')) {
        throw new Error('TTS returned non-audio content');
      }

      const responseForCache = res.clone();
      const blob = await res.blob();
      storeMemoryTtsBlob(cacheUrl, blob);
      recordTtsMetric('networkHits');

      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await caches.open(TTS_AUDIO_CACHE_NAME);
          await cache.put(cacheUrl, responseForCache);
        } catch {
          // Ignore quota or Cache API storage errors
        }
      }

      return blob;
    } catch (err) {
      recordTtsMetric('networkErrors');
      throw err;
    }
  })();

  ttsInFlightRequests.set(cacheUrl, requestPromise);
  try {
    return await requestPromise;
  } finally {
    ttsInFlightRequests.delete(cacheUrl);
  }
}

export const sounds = new SoundManager();
