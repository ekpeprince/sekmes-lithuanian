'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, type LiveConnectConfig, type LiveServerMessage, type Session } from '@google/genai';
import { Mic, MicOff, PhoneOff, Radio, Sparkles, Volume2, AlertCircle } from 'lucide-react';

export interface AisteLiveCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenario: string;
  scenarioTitle: string;
  customTopic?: string;
  customRole?: string;
  learnerMemory?: string;
  onTurnCommitted?: (turn: { userText?: string; assistantText?: string }) => void;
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
  onTurnCommitted,
}) => {
  const [status, setStatus] = useState<CallStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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

  useEffect(() => {
    onTurnCommittedRef.current = onTurnCommitted;
  }, [onTurnCommitted]);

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

  // Call duration timer
  useEffect(() => {
    if (!isOpen || (status !== 'connected' && status !== 'speaking')) return;
    const interval = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, status]);

  // Main session lifecycle
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setStatus('connecting');
    setErrorMessage(null);
    setIsMuted(false);
    isMutedRef.current = false;
    setLiveUserCaption('');
    setLiveAisteCaption('');
    setElapsedSeconds(0);
    pendingUserTranscriptRef.current = '';
    pendingAisteTranscriptRef.current = '';

    const startLiveSession = async () => {
      try {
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'token',
            scenario,
            customTopic,
            customRole,
            learnerMemory,
          }),
        });

        const bootstrap: {
          token?: string;
          model?: string;
          config?: LiveConnectConfig;
          error?: string;
        } = await res.json();

        if (!res.ok || !bootstrap.token || !bootstrap.model || !bootstrap.config) {
          throw new Error(bootstrap.error || 'Could not initialize Gemini Live session.');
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
              const content = msg.serverContent;
              if (!content) return;

              if (content.interrupted) {
                stopAllPlayback();
                setStatus('connected');
              }

              if (content.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    enqueueAudioChunk(part.inlineData.data);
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
                flushPendingTurn();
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
  }, [
    isOpen,
    scenario,
    customTopic,
    customRole,
    learnerMemory,
    cleanupCall,
    enqueueAudioChunk,
    flushPendingTurn,
    stopAllPlayback,
  ]);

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

  if (!isOpen) return null;

  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-slate-900 via-emerald-950 to-slate-900 text-white p-6 shadow-2xl border border-emerald-500/30 flex flex-col items-center gap-5 relative overflow-hidden">
        {/* Top bar */}
        <div className="w-full flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
            <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
            <span>Aistė Live</span>
          </span>
          <span className="font-mono font-bold text-slate-300">
            {status === 'connected' || status === 'speaking' ? `${mins}:${secs}` : '--:--'}
          </span>
        </div>

        {/* Animated Aistė Voice Orb */}
        <div className="relative flex items-center justify-center my-2">
          {status === 'speaking' && (
            <>
              <span className="absolute w-36 h-36 rounded-full bg-emerald-400/20 animate-ping" />
              <span className="absolute w-28 h-28 rounded-full bg-amber-400/20 animate-pulse" />
            </>
          )}
          <div
            className={`relative w-24 h-24 rounded-full flex items-center justify-center shadow-xl border-2 transition-all duration-300 ${
              status === 'speaking'
                ? 'bg-gradient-to-tr from-emerald-500 to-amber-400 border-white scale-105'
                : status === 'connected'
                ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 border-emerald-300/60'
                : status === 'error'
                ? 'bg-rose-900/70 border-rose-400/60'
                : 'bg-slate-800 border-slate-600 animate-pulse'
            }`}
          >
            {status === 'error' ? (
              <AlertCircle className="w-10 h-10 text-rose-300" />
            ) : status === 'speaking' ? (
              <Volume2 className="w-10 h-10 text-slate-950 animate-bounce" />
            ) : (
              <Sparkles className="w-10 h-10 text-white" />
            )}
          </div>
        </div>

        {/* Title & Status */}
        <div className="text-center space-y-1">
          <h3 className="text-xl font-black tracking-tight">Aistė • Live Lithuanian Call</h3>
          <p className="text-xs text-emerald-200/80 font-medium">{scenarioTitle}</p>
          <p className="text-xs font-bold text-amber-300 pt-1">
            {status === 'connecting' && 'Connecting to Aistė live voice...'}
            {status === 'connected' && (isMuted ? 'Microphone muted' : 'Listening — speak naturally in Lithuanian!')}
            {status === 'speaking' && 'Aistė is speaking... (speak anytime to interrupt)'}
            {status === 'closed' && 'Call ended'}
            {status === 'error' && 'Connection issue'}
          </p>
        </div>

        {/* Live Captions Box */}
        <div className="w-full min-h-[96px] max-h-40 overflow-y-auto rounded-2xl bg-black/35 border border-white/10 p-3.5 space-y-2 text-xs">
          {errorMessage ? (
            <p className="text-rose-300 font-semibold text-center">{errorMessage}</p>
          ) : liveUserCaption || liveAisteCaption ? (
            <>
              {liveUserCaption && (
                <div className="text-emerald-300">
                  <span className="font-black uppercase text-[10px] tracking-wider text-emerald-400 mr-1.5">
                    You:
                  </span>
                  <span className="font-medium">{liveUserCaption}</span>
                </div>
              )}
              {liveAisteCaption && (
                <div className="text-white">
                  <span className="font-black uppercase text-[10px] tracking-wider text-amber-300 mr-1.5">
                    Aistė:
                  </span>
                  <span className="font-semibold">{liveAisteCaption}</span>
                </div>
              )}
            </>
          ) : (
            <p className="text-slate-400 text-center italic py-4">
              Live Lithuanian captions will appear here as you and Aistė speak...
            </p>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-5 pt-1">
          <button
            type="button"
            onClick={handleToggleMute}
            disabled={status !== 'connected' && status !== 'speaking'}
            className={`w-13 h-13 rounded-full flex items-center justify-center transition active:scale-95 cursor-pointer border disabled:opacity-40 ${
              isMuted
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
            }`}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="px-6 h-13 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition active:scale-95 cursor-pointer"
            title="End live call"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Call</span>
          </button>
        </div>

        <p className="text-[10px] text-slate-400 text-center">
          Tip: Wear headphones for crisp barge-in without speaker echo.
        </p>
      </div>
    </div>
  );
};
