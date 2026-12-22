'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { GoogleGenAI, type LiveConnectConfig, type LiveServerMessage, type Session } from '@google/genai';
import { Mic, MicOff, PhoneOff, AlertCircle } from 'lucide-react';
import {
  normalizeNsaExamScore,
  type NsaExamScorePayload,
} from '@/lib/aiste-exam-simulator';
import { useAuth } from '@/contexts/AuthContext';

const MAX_CALL_DURATION_SECONDS = 300; // Hard 5-minute session cap
const WARNING_THRESHOLD_SECONDS = 270; // Show 30s warning at 4:30

export interface AisteLiveCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenario: string;
  scenarioTitle: string;
  customTopic?: string;
  customRole?: string;
  learnerMemory?: string;
  completedModuleIds?: string[];
  onTurnCommitted?: (turn: { userText?: string; assistantText?: string }) => void;
  onExamScoreSubmitted?: (score: NsaExamScorePayload) => void;
}

type CallStatus = 'connecting' | 'connected' | 'speaking' | 'error' | 'closed';

const PCM_WORKLET_CODE = `
class Pcm16kCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.targetRate = 16000;
    this.chunkSamples = 2048; // 128ms at 16kHz mono 16-bit PCM
    this.phase = 0;
    this.prevSample = 0;
  }

  floatToInt16(sample) {
    const clamped = Math.max(-1, Math.min(1, sample));
    return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;

    // Downmix to mono if browser delivers multiple channels
    const channelCount = input.length;
    const frameCount = input[0].length;
    let mono = input[0];
    if (channelCount > 1) {
      mono = new Float32Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        let sum = 0;
        for (let c = 0; c < channelCount; c++) {
          sum += input[c][i] || 0;
        }
        mono[i] = sum / channelCount;
      }
    }

    const ratio = sampleRate / this.targetRate;

    if (Math.abs(ratio - 1) < 0.001) {
      for (let i = 0; i < frameCount; i++) {
        this.buffer.push(this.floatToInt16(mono[i]));
      }
    } else {
      // Phase-continuous linear interpolation with simple pre-averaging when downsampling
      let pos = this.phase;
      while (pos < frameCount) {
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const s0 = idx === 0 ? this.prevSample : mono[idx - 1];
        const s1 = mono[idx];
        const interp = s0 + (s1 - s0) * frac;
        this.buffer.push(this.floatToInt16(interp));
        pos += ratio;
      }
      this.phase = pos - frameCount;
      this.prevSample = mono[frameCount - 1];
    }

    while (this.buffer.length >= this.chunkSamples) {
      const slice = this.buffer.splice(0, this.chunkSamples);
      const pcm16 = new Int16Array(slice.length);
      for (let i = 0; i < slice.length; i++) {
        pcm16[i] = slice[i];
      }
      this.port.postMessage(pcm16.buffer, [pcm16.buffer]);
    }

    return true;
  }
}
registerProcessor('pcm-16k-capture', Pcm16kCaptureProcessor);
`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = byteLength / 2;
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export const AisteLiveCallModal: React.FC<AisteLiveCallModalProps> = ({
  isOpen,
  onClose,
  scenario,
  scenarioTitle,
  customTopic,
  customRole,
  learnerMemory,
  completedModuleIds,
  onTurnCommitted,
  onExamScoreSubmitted,
}) => {
  const { user } = useAuth();
  const [status, setStatus] = useState<CallStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveAisteCaption, setLiveAisteCaption] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const sessionRef = useRef<Session | null>(null);
  const isMutedRef = useRef(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef<number>(0);

  const pendingUserTranscriptRef = useRef('');
  const pendingAisteTranscriptRef = useRef('');
  const onTurnCommittedRef = useRef(onTurnCommitted);
  const onExamScoreSubmittedRef = useRef(onExamScoreSubmitted);
  const learnerMemoryRef = useRef(learnerMemory);
  const completedModuleIdsRef = useRef(completedModuleIds);
  const userRef = useRef(user);

  useEffect(() => {
    onTurnCommittedRef.current = onTurnCommitted;
  }, [onTurnCommitted]);

  useEffect(() => {
    onExamScoreSubmittedRef.current = onExamScoreSubmitted;
  }, [onExamScoreSubmitted]);

  useEffect(() => {
    learnerMemoryRef.current = learnerMemory;
  }, [learnerMemory]);

  useEffect(() => {
    completedModuleIdsRef.current = completedModuleIds;
  }, [completedModuleIds]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const stopAllPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    });
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }, []);

  const flushPendingTurn = useCallback(() => {
    const userText = pendingUserTranscriptRef.current.trim();
    const assistantText = pendingAisteTranscriptRef.current.trim();
    if (userText || assistantText) {
      pendingUserTranscriptRef.current = '';
      pendingAisteTranscriptRef.current = '';
      onTurnCommittedRef.current?.({
        userText: userText || undefined,
        assistantText: assistantText || undefined,
      });
    }
  }, []);

  const cleanupCall = useCallback(() => {
    flushPendingTurn();
    stopAllPlayback();

    if (sessionRef.current) {
      try {
        sessionRef.current.close();
      } catch {
        // Ignore close errors
      }
      sessionRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }

    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }

    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
  }, [flushPendingTurn, stopAllPlayback]);

  const enqueueAudioChunk = useCallback(
    (base64Pcm: string) => {
      const ctx = playbackCtxRef.current;
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const samples = base64ToFloat32Pcm(base64Pcm);
      if (samples.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
      audioBuffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const startAt = Math.max(ctx.currentTime + 0.015, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      setStatus('speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          setStatus((prev) => (prev === 'speaking' ? 'connected' : prev));
        }
      };

      source.start(startAt);
    },
    []
  );

  const enqueueAudioChunkRef = useRef(enqueueAudioChunk);
  const flushPendingTurnRef = useRef(flushPendingTurn);
  const stopAllPlaybackRef = useRef(stopAllPlayback);

  useEffect(() => {
    enqueueAudioChunkRef.current = enqueueAudioChunk;
  }, [enqueueAudioChunk]);

  useEffect(() => {
    flushPendingTurnRef.current = flushPendingTurn;
  }, [flushPendingTurn]);

  useEffect(() => {
    stopAllPlaybackRef.current = stopAllPlayback;
  }, [stopAllPlayback]);

  // Call duration timer + hard 5-minute (300s) auto-disconnect cap
  useEffect(() => {
    if (!isOpen || (status !== 'connected' && status !== 'speaking')) return;
    const interval = setInterval(() => {
      setElapsedSeconds((s) => {
        const next = s + 1;
        if (next >= MAX_CALL_DURATION_SECONDS) {
          clearInterval(interval);
          cleanupCall();
          setStatus('closed');
          setSessionNotice('5-minute session limit reached. Start a new call anytime to continue.');
          return MAX_CALL_DURATION_SECONDS;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, status, cleanupCall]);

  // Main session lifecycle
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setStatus('connecting');
    setErrorMessage(null);
    setSessionNotice(null);
    setIsMuted(false);
    isMutedRef.current = false;
    setLiveUserCaption('');
    setLiveAisteCaption('');
    setElapsedSeconds(0);
    pendingUserTranscriptRef.current = '';
    pendingAisteTranscriptRef.current = '';

    const startLiveSession = async () => {
      try {
        const currentUser = userRef.current;
        if (!currentUser) {
          setErrorMessage('Please sign in to start a live voice call with Aistė.');
          setStatus('error');
          return;
        }

        const idToken = await currentUser.getIdToken();
        if (cancelled) return;

        // 1. Request microphone stream early so browser gesture activates AudioContext
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
            sampleRate: 16000,
          },
        });
        if (cancelled) {
          micStream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = micStream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const playbackCtx = new AudioCtx({ sampleRate: 24000 });
        playbackCtxRef.current = playbackCtx;

        // 2. Fetch ephemeral token + server-built LiveConnectConfig (with aiste_24k.pcm Base64)
        const res = await fetch('/api/tutor/live', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: 'token',
            scenario,
            customTopic,
            customRole,
            learnerMemory: learnerMemoryRef.current,
            completedModuleIds: completedModuleIdsRef.current,
          }),
        });

        const rawText = await res.text();
        let bootstrap: {
          token?: string;
          model?: string;
          config?: LiveConnectConfig;
          error?: string;
        } = {};
        if (rawText) {
          try {
            bootstrap = JSON.parse(rawText);
          } catch {
            // Non-JSON error response from server
          }
        }

        if (!res.ok || !bootstrap.token || !bootstrap.model || !bootstrap.config) {
          throw new Error(
            bootstrap.error ||
              `Live voice service is temporarily unavailable (HTTP ${res.status}). Please try again.`
          );
        }

        if (cancelled) return;

        // 3. Connect directly to gemini-3.8-live using the ephemeral token
        const ai = new GoogleGenAI({
          apiKey: bootstrap.token,
          httpOptions: { apiVersion: 'v1alpha' },
        });

        const session = await ai.live.connect({
          model: bootstrap.model,
          config: bootstrap.config,
          callbacks: {
            onopen: () => {
              if (!cancelled) {
                setStatus('connected');
              }
            },
            onmessage: (msg: LiveServerMessage) => {
              if (cancelled) return;

              // Handle `submit_nsa_exam_score` tool calls from Aistė NŠA Exam Simulator
              const functionCalls = msg.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0) {
                for (const fc of functionCalls) {
                  if (fc.name === 'submit_nsa_exam_score') {
                    const fallbackLevel = scenario === 'nsa-exam-a2' ? 'A2' : 'A1';
                    const normalized = normalizeNsaExamScore(
                      (fc.args || {}) as Record<string, unknown>,
                      fallbackLevel
                    );
                    onExamScoreSubmittedRef.current?.(normalized);

                    try {
                      sessionRef.current?.sendToolResponse({
                        functionResponses: [
                          {
                            id: fc.id,
                            name: fc.name,
                            response: {
                              ok: true,
                              recorded: true,
                              passed: normalized.passed,
                              overallScore: normalized.overallScore,
                            },
                          },
                        ],
                      });
                    } catch {
                      // Session may already be closing
                    }
                  }
                }
              }
              const content = msg.serverContent;
              if (!content) return;

              if (content.interrupted) {
                stopAllPlaybackRef.current();
                setStatus('connected');
              }

              if (content.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    enqueueAudioChunkRef.current(part.inlineData.data);
                  }
                }
              }

              if (content.inputTranscription?.text) {
                pendingUserTranscriptRef.current += content.inputTranscription.text;
                setLiveUserCaption(pendingUserTranscriptRef.current.trim());
              }

              if (content.outputTranscription?.text) {
                pendingAisteTranscriptRef.current += content.outputTranscription.text;
                setLiveAisteCaption(pendingAisteTranscriptRef.current.trim());
              }

              if (content.turnComplete) {
                flushPendingTurnRef.current();
              }
            },
            onerror: (ev: ErrorEvent) => {
              if (!cancelled) {
                setErrorMessage(ev.message || 'Live voice connection encountered an error.');
                setStatus('error');
              }
            },
            onclose: () => {
              if (!cancelled) {
                setStatus('closed');
              }
            },
          },
        });

        if (cancelled) {
          session.close();
          return;
        }
        sessionRef.current = session;
        setStatus('connected');

        // 4. Start 16kHz PCM microphone capture worklet -> stream to Gemini Live
        const captureCtx = new AudioCtx({ sampleRate: 16000 });
        captureCtxRef.current = captureCtx;
        if (captureCtx.state === 'suspended') {
          await captureCtx.resume();
        }

        const workletBlob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
        const workletUrl = URL.createObjectURL(workletBlob);
        workletUrlRef.current = workletUrl;

        await captureCtx.audioWorklet.addModule(workletUrl);
        const micSource = captureCtx.createMediaStreamSource(micStream);
        const workletNode = new AudioWorkletNode(captureCtx, 'pcm-16k-capture');
        const silentGain = captureCtx.createGain();
        silentGain.gain.value = 0;

        workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
          if (cancelled || isMutedRef.current || !sessionRef.current) return;
          const base64Pcm = arrayBufferToBase64(event.data);
          try {
            sessionRef.current.sendRealtimeInput({
              audio: {
                data: base64Pcm,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch {
            // Ignore transient send errors when closing
          }
        };

        micSource.connect(workletNode);
        workletNode.connect(silentGain);
        silentGain.connect(captureCtx.destination);

        // 5. Prompt Aistė to greet the learner warmly in Lithuanian
        session.sendRealtimeInput({
          text: 'Pasisveikink šiltai lietuviškai vienu trumpu sakiniu kaip Aistė ir paklausk, kaip sekasi!',
        });
      } catch (err) {
        if (!cancelled) {
          console.error('[AisteLiveCallModal] Setup failed:', err);
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to start live voice call.'
          );
          setStatus('error');
        }
      }
    };

    startLiveSession();

    return () => {
      cancelled = true;
      cleanupCall();
    };
  }, [isOpen, scenario, customTopic, customRole, cleanupCall]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;

    if (nextMuted && sessionRef.current) {
      try {
        sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Ignore
      }
    }
  };

  const handleHangUp = () => {
    cleanupCall();
    onClose();
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');
  const isSpeaking = status === 'speaking';
  const isLive = status === 'connected' || status === 'speaking';

  const quietStatusLabel =
    status === 'connecting'
      ? 'Connecting'
      : status === 'error'
      ? 'Connection issue'
      : status === 'closed'
      ? 'Call ended'
      : isMuted
      ? 'Muted'
      : isSpeaking
      ? 'Speaking'
      : 'Listening';

  const modalContent = (
    <div
      className="fixed inset-0 flex items-center justify-center z-50 bg-black/70 backdrop-blur-md p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Aistė Live Call"
    >
      <div className="bg-[#0E1114] border border-white/10 rounded-3xl shadow-2xl max-w-md w-full p-8 text-white flex flex-col items-center relative">
        {/* Top Bar */}
        <div className="w-full flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'error'
                  ? 'bg-red-400'
                  : isLive
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-zinc-500 animate-pulse'
              }`}
            />
            <span>Aistė Live</span>
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            {isLive ? `${mins}:${secs}` : '--:--'}
          </span>
        </div>

        {/* Centerpiece: Refined 88px Minimalist Orb & Reactive Waveform */}
        <div className="relative flex items-center justify-center mt-8 mb-6">
          {/* Subtle reactive outer halo */}
          <span
            className={`absolute rounded-full border transition-all duration-500 pointer-events-none ${
              isSpeaking
                ? 'w-[124px] h-[124px] border-white/15 bg-white/[0.03] scale-105 animate-pulse'
                : isLive && !isMuted
                ? 'w-[108px] h-[108px] border-white/10 scale-100'
                : 'w-[96px] h-[96px] border-white/5 scale-95 opacity-60'
            }`}
          />
          {isSpeaking && (
            <span className="absolute w-[140px] h-[140px] rounded-full border border-white/[0.06] animate-ping pointer-events-none" />
          )}

          {/* 88px Matte Metallic Orb */}
          <div
            className={`relative w-[88px] h-[88px] rounded-full flex items-center justify-center border transition-all duration-300 shadow-inner ${
              status === 'error'
                ? 'bg-red-950/40 border-red-500/30'
                : isSpeaking
                ? 'bg-gradient-to-b from-zinc-700/80 to-zinc-900 border-white/25 scale-[1.03]'
                : 'bg-gradient-to-b from-zinc-800/90 to-zinc-950 border-white/15'
            }`}
          >
            {status === 'error' ? (
              <AlertCircle className="w-7 h-7 text-red-400" />
            ) : (
              <div className="flex items-center justify-center gap-1 h-7" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((bar) => {
                  const speakingHeights = ['h-3', 'h-6', 'h-7', 'h-5', 'h-3'];
                  const listeningHeights = ['h-1.5', 'h-2.5', 'h-3.5', 'h-2.5', 'h-1.5'];
                  const mutedHeights = ['h-1', 'h-1', 'h-1', 'h-1', 'h-1'];
                  const barHeight = isMuted
                    ? mutedHeights[bar]
                    : isSpeaking
                    ? speakingHeights[bar]
                    : listeningHeights[bar];

                  return (
                    <span
                      key={bar}
                      style={{
                        animationDelay: `${bar * 110}ms`,
                        animationDuration: isSpeaking ? '650ms' : '1600ms',
                      }}
                      className={`w-[3px] rounded-full transition-all duration-300 ${barHeight} ${
                        isMuted
                          ? 'bg-zinc-600'
                          : isSpeaking
                          ? 'bg-white animate-pulse'
                          : isLive
                          ? 'bg-zinc-400 animate-pulse'
                          : 'bg-zinc-600 animate-pulse'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Identity & Quiet Status */}
        <div className="text-center">
          <h3 className="text-xl font-semibold tracking-tight text-white">Aistė</h3>
          <p className="text-sm text-zinc-400 mt-1">Lithuanian Tutor • {scenarioTitle}</p>
          <p className="text-xs text-zinc-500 mt-2">{quietStatusLabel}</p>
        </div>

        {/* Borderless Live Captions */}
        <div className="w-full min-h-[100px] max-h-[140px] overflow-y-auto mt-6 mb-7 px-1 flex flex-col justify-center space-y-2.5 text-sm leading-relaxed text-center">
          {errorMessage ? (
            <p className="text-red-400 text-xs">{errorMessage}</p>
          ) : sessionNotice ? (
            <p className="text-amber-300 text-xs font-medium">{sessionNotice}</p>
          ) : (
            <>
              {isLive && elapsedSeconds >= WARNING_THRESHOLD_SECONDS && (
                <p className="text-amber-300/90 text-[11px] font-medium tabular-nums">
                  {Math.max(0, MAX_CALL_DURATION_SECONDS - elapsedSeconds)}s remaining in this 5-minute session
                </p>
              )}
              {liveUserCaption && (
                <p className="text-zinc-400">{liveUserCaption}</p>
              )}
              {liveAisteCaption && (
                <p className="text-white">{liveAisteCaption}</p>
              )}
            </>
          )}
        </div>

        {/* Minimalist Circular Call Controls */}
        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={handleToggleMute}
            disabled={!isLive}
            className={`w-[52px] h-[52px] rounded-full flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-35 ${
              isMuted
                ? 'bg-white text-zinc-950 hover:bg-zinc-200'
                : 'bg-white/10 hover:bg-white/15 text-white'
            }`}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="w-[52px] h-[52px] rounded-full bg-red-500/90 hover:bg-red-500 text-white flex items-center justify-center shadow-lg shadow-red-500/20 transition-all duration-200 active:scale-95 cursor-pointer"
            aria-label="End call"
            title="End call"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
