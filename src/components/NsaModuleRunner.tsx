'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  Clock,
  BookOpen,
  Sparkles,
  Loader2,
  AlertTriangle,
  Award,
  Volume2,
  Lock,
  Flame,
  Headphones,
  FileText,
  Crown,
  Layers,
  PenLine,
  LogIn,
} from 'lucide-react';
import {
  NsaModule,
  CurriculumNode,
  evaluateExerciseAnswer,
} from '@/data/curriculum-a1-a2';
import { DiacriticQuickBar } from '@/components/DiacriticQuickBar';
import { AuthModal } from '@/components/AuthModal';
import { useAuth } from '@/contexts/AuthContext';
import { useGame } from '@/context/GameContext';
import { sounds, fetchCachedTtsBlob } from '@/lib/audio';
import { haptics } from '@/lib/haptics';
import { logEvent } from '@/lib/telemetry';

interface NsaModuleRunnerProps {
  module: NsaModule;
  node: CurriculumNode;
  onClose: () => void;
  onComplete: (result: {
    moduleId: string;
    nodeId: string;
    nodeType: CurriculumNode['nodeType'];
    score: number;
    passed: boolean;
    xpAwarded: number;
    comboBonusXp: number;
  }) => Promise<void> | void;
}

interface WritingGradeResult {
  overallScore: number;
  passed: boolean;
  wordCount: number;
  breakdown: {
    taskCompletion: number;
    structure: number;
    grammarAndCases: number;
    orthographyAndDiacritics: number;
  };
  errors: Array<{
    original: string;
    correction: string;
    type: string;
    reason: string;
  }>;
  correctedLithuanian: string;
  examinerNote: string;
}

function deterministicShuffle(items: string[], seedStr: string): string[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const NODE_HEADER_ICONS = {
  vocab: BookOpen,
  grammar: Layers,
  comprehension: Headphones,
  production: PenLine,
  checkpoint: Crown,
};

export const NsaModuleRunner: React.FC<NsaModuleRunnerProps> = ({
  module,
  node,
  onClose,
  onComplete,
}) => {
  const { user, loading: authLoading } = useAuth();
  const { addMistake } = useGame();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [guestResultSaved, setGuestResultSaved] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [builtWordIndices, setBuiltWordIndices] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [diacriticMismatch, setDiacriticMismatch] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [comboStreak, setComboStreak] = useState(0);
  const [comboBonusXp, setComboBonusXp] = useState(0);
  const [finished, setFinished] = useState(false);
  const [finalScoreOverride, setFinalScoreOverride] = useState<number | null>(null);
  const [isSavingProgress, setIsSavingProgress] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Audio playback state (enforces max 2 plays for listening tasks)
  const [audioPlaysUsed, setAudioPlaysUsed] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioSpeed, setAudioSpeed] = useState<'slow' | 'normal' | 'fast'>('normal');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  const AUDIO_SPEED_RATES: Record<'slow' | 'normal' | 'fast', number> = {
    slow: 0.85,
    normal: 1.1,
    fast: 1.25,
  };

  // RAG Grammar Tip state
  const [ragExplanation, setRagExplanation] = useState<string | null>(null);
  const [isLoadingRag, setIsLoadingRag] = useState(false);

  // Writing (Node 4 Production) state
  const [writingText, setWritingText] = useState('');
  const [isGradingWriting, setIsGradingWriting] = useState(false);
  const [writingGrade, setWritingGrade] = useState<WritingGradeResult | null>(null);
  const [writingError, setWritingError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Optional exam countdown timer (e.g. Unit 6 & Unit 12 checkpoints)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    node.timedMinutes ? node.timedMinutes * 60 : null
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const lessonStartMsRef = useRef<number>(Date.now());
  const lessonCompletedRef = useRef<boolean>(false);
  const lessonAbandonedRef = useRef<boolean>(false);
  const latestProgressRef = useRef<{
    exerciseIndex: number;
    exerciseType: string;
    grammarTopic: string;
  }>({
    exerciseIndex: 0,
    exerciseType: node.exercises[0]?.type || 'unknown',
    grammarTopic: node.exercises[0]?.grammarTopic || '',
  });

  const emitLessonAbandon = () => {
    if (lessonCompletedRef.current || lessonAbandonedRef.current) return;
    lessonAbandonedRef.current = true;
    const latest = latestProgressRef.current;
    void logEvent({
      eventType: 'LESSON_ABANDON',
      metadata: {
        moduleId: module.id,
        nodeId: node.id,
        nodeType: node.nodeType,
        cefr: module.cefr,
        exerciseIndex: latest.exerciseIndex,
        totalExercises: node.exercises.length,
        exerciseType: latest.exerciseType,
        grammarTopic: latest.grammarTopic,
        elapsedMs: Math.max(0, Date.now() - lessonStartMsRef.current),
      },
    });
  };

  useEffect(() => {
    lessonStartMsRef.current = Date.now();
    lessonCompletedRef.current = false;
    lessonAbandonedRef.current = false;
    void logEvent({
      eventType: 'LESSON_START',
      metadata: {
        moduleId: module.id,
        nodeId: node.id,
        nodeType: node.nodeType,
        cefr: module.cefr,
        totalExercises: node.exercises.length,
      },
    });
    return () => {
      emitLessonAbandon();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module.id, node.id]);

  useEffect(() => {
    const cur = node.exercises[currentIdx];
    latestProgressRef.current = {
      exerciseIndex: currentIdx,
      exerciseType: cur?.type || 'unknown',
      grammarTopic: cur?.grammarTopic || '',
    };
  }, [currentIdx, node.exercises]);

  useEffect(() => {
    setAudioError(null);
    return () => {
      if (ttsAbortRef.current) {
        ttsAbortRef.current.abort();
        ttsAbortRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setIsAudioPlaying(false);
    };
  }, [currentIdx]);

  useEffect(() => {
    if (secondsLeft === null || finished) return;
    if (secondsLeft <= 0) {
      setFinished(true);
      return;
    }
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft, finished]);

  const exercise = node.exercises[currentIdx];
  const totalExercises = node.exercises.length;
  const isWritingFailed =
    exercise?.type === 'writing' && submitted && Boolean(writingGrade && !writingGrade.passed);
  const progressPct = isWritingFailed
    ? totalExercises === 1
      ? (writingGrade?.overallScore ?? 0)
      : Math.round((currentIdx / totalExercises) * 100)
    : Math.round(((currentIdx + (submitted ? 1 : 0)) / totalExercises) * 100);
  const NodeIcon = NODE_HEADER_ICONS[node.nodeType];

  const shuffledWordBank = useMemo(() => {
    if (!exercise?.wordBank) return [];
    return deterministicShuffle(exercise.wordBank, exercise.id);
  }, [exercise]);

  const shuffledOptions = useMemo(() => {
    if (!exercise?.options) return [];
    return deterministicShuffle(exercise.options, `${exercise.id}-opts`);
  }, [exercise]);

  const builtSentence = useMemo(
    () => builtWordIndices.map((idx) => shuffledWordBank[idx]).join(' '),
    [builtWordIndices, shuffledWordBank]
  );

  const maxPlays = exercise?.type === 'listening' ? exercise.maxAudioPlays ?? 2 : null;
  const canPlayAudio = !isAudioPlaying && (maxPlays === null || audioPlaysUsed < maxPlays);

  const handlePlayAudio = async (overrideText?: string) => {
    const textToSpeak = (
      typeof overrideText === 'string' ? overrideText : exercise?.audioTextLt
    )?.trim();
    if (!textToSpeak || !canPlayAudio) return;
    setIsAudioPlaying(true);
    setAudioError(null);

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 15_000);

    try {
      const blob = await fetchCachedTtsBlob(textToSpeak, {
        signal: controller.signal,
      });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.preservesPitch = true;
      (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      const effectiveRate =
        node.hideHints && exercise?.type === 'listening'
          ? AUDIO_SPEED_RATES.normal
          : AUDIO_SPEED_RATES[audioSpeed];
      audio.playbackRate = effectiveRate;
      audioRef.current = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setIsAudioPlaying(false);
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setIsAudioPlaying(false);
          reject(new Error('Audio playback failed'));
        };
        audio
          .play()
          .then(() => {
            if (maxPlays !== null) {
              setAudioPlaysUsed((prev) => prev + 1);
            }
          })
          .catch((playErr) => {
            URL.revokeObjectURL(url);
            setIsAudioPlaying(false);
            reject(playErr);
          });
      });
    } catch (err) {
      const isAbortedByTimeout = err instanceof Error && err.name === 'AbortError';
      if (ttsAbortRef.current === controller) {
        setAudioError(
          isAbortedByTimeout
            ? 'Audio timed out. Tap Play to try again.'
            : 'Could not load audio. Tap Play to try again.'
        );
      }
    } finally {
      clearTimeout(timeoutId);
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
      setIsAudioPlaying(false);
    }
  };

  const handleInsertDiacritic = (char: string) => {
    if (exercise?.type === 'writing') {
      const el = textareaRef.current;
      if (!el) {
        setWritingText((prev) => prev + char);
        return;
      }
      const start = el.selectionStart ?? writingText.length;
      const end = el.selectionEnd ?? writingText.length;
      const next = writingText.slice(0, start) + char + writingText.slice(end);
      setWritingText(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + char.length, start + char.length);
      });
      return;
    }

    const el = inputRef.current;
    if (!el) {
      setTypedAnswer((prev) => prev + char);
      return;
    }
    const start = el.selectionStart ?? typedAnswer.length;
    const end = el.selectionEnd ?? typedAnswer.length;
    const next = typedAnswer.slice(0, start) + char + typedAnswer.slice(end);
    setTypedAnswer(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + char.length, start + char.length);
    });
  };

  const fetchRagExplanation = async (userAnswer: string) => {
    setIsLoadingRag(true);
    setRagExplanation(null);
    try {
      const res = await fetch('/api/tutor/explain-mistake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cefr: module.cefr,
          moduleId: module.id,
          grammarTopic: exercise.grammarTopic,
          prompt: `${exercise.promptLt} (${exercise.promptEn})`,
          sentence: exercise.sentenceWithBlank || exercise.audioTextLt || undefined,
          userAnswer,
          correctAnswer: exercise.correctAnswer,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.explanation) {
          setRagExplanation(data.explanation);
        }
      }
    } catch {
      // Fallback to curated explanation
    } finally {
      setIsLoadingRag(false);
    }
  };

  const handleCheck = () => {
    if (submitted) return;
    const answer =
      exercise.type === 'typing'
        ? typedAnswer
        : exercise.type === 'sentence_builder'
        ? builtSentence
        : selectedOption;
    if (!answer.trim()) return;

    const evaluation = evaluateExerciseAnswer(answer, exercise);
    setSubmitted(true);
    setIsCorrect(evaluation.isCorrect);
    setDiacriticMismatch(evaluation.diacriticMismatch);

    void logEvent({
      eventType: 'EXERCISE_ANSWER',
      metadata: {
        moduleId: module.id,
        nodeId: node.id,
        cefr: module.cefr,
        exerciseId: exercise.id,
        exerciseType: exercise.type,
        grammarTopic: exercise.grammarTopic,
        isCorrect: evaluation.isCorrect,
        diacriticMismatch: evaluation.diacriticMismatch,
      },
    });

    if (evaluation.isCorrect) {
      setCorrectCount((prev) => prev + 1);
      const nextStreak = comboStreak + 1;
      setComboStreak(nextStreak);
      if (nextStreak >= 3) {
        setComboBonusXp((prev) => prev + 5);
        haptics.victory();
      } else {
        haptics.success();
      }
      sounds.playSuccess();
    } else {
      setComboStreak(0);
      haptics.error();
      sounds.playError();
      addMistake({
        id: `${module.id}_${node.id}_${exercise.id}`,
        exercisePrompt:
          module.cefr === 'A1' && exercise.promptEn
            ? `${exercise.promptEn} (${exercise.promptLt})`
            : `${exercise.promptLt} (${exercise.promptEn})`,
        exerciseType: exercise.type,
        correctAnswer: exercise.correctAnswer,
        userAnswer: answer.trim(),
        explanation: exercise.explanationEn
          ? `${exercise.explanationEn} (${exercise.explanation})`
          : exercise.explanation,
        options: exercise.options?.length ? exercise.options : undefined,
        sentenceWithBlank: exercise.sentenceWithBlank,
        sentenceTranslationEn: exercise.sentenceTranslationEn,
        readingContext: exercise.readingCard
          ? [exercise.readingCard.header, ...exercise.readingCard.bodyLines].join(' • ')
          : undefined,
        strictDiacritics: exercise.strictDiacritics,
        audioText: exercise.audioTextLt || exercise.correctAnswer,
      });
      void fetchRagExplanation(answer);
    }
  };

  const handleGradeWriting = async () => {
    if (!exercise.writingPrompt || !writingText.trim() || isGradingWriting) return;
    if (/\[[^\]]*\]/.test(writingText)) {
      setWritingError(
        'Please replace all bracket placeholders (like [...]) with your own Lithuanian words before submitting.'
      );
      return;
    }
    if (/\s\/\s/.test(writingText)) {
      setWritingError(
        'Please choose one option instead of leaving "/" template choices (for example, pick "studijuoju" or "dirbu").'
      );
      return;
    }
    setIsGradingWriting(true);
    setWritingError(null);
    setWritingGrade(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25_000);
    let graded: WritingGradeResult | null = null;

    try {
      const res = await fetch('/api/tutor/grade-writing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cefr: module.cefr,
          promptTitle: exercise.writingPrompt.title,
          promptInstructions: exercise.writingPrompt.instructions,
          bulletPoints: exercise.writingPrompt.bulletPoints,
          minWords: exercise.writingPrompt.minWords,
          maxWords: exercise.writingPrompt.maxWords,
          submission: writingText,
        }),
        signal: controller.signal,
      });

      const rawText = await res.text();
      let data: { error?: string } & Partial<WritingGradeResult> = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          // Non-JSON response body
        }
      }

      if (!res.ok) {
        setWritingError(
          data?.error || `Grading failed (HTTP ${res.status}). Please try again.`
        );
        return;
      }

      if (typeof data.overallScore !== 'number') {
        setWritingError('Received an invalid grading response. Please try again.');
        return;
      }

      graded = data as WritingGradeResult;
      setWritingGrade(graded);
      setSubmitted(true);
      setIsCorrect(graded.passed);
      setFinalScoreOverride(graded.overallScore);

      void logEvent({
        eventType: 'EXERCISE_ANSWER',
        metadata: {
          moduleId: module.id,
          nodeId: node.id,
          cefr: module.cefr,
          exerciseId: exercise.id,
          exerciseType: 'writing',
          grammarTopic: exercise.grammarTopic,
          isCorrect: graded.passed,
          score: graded.overallScore,
          errorTypes: Array.isArray(graded.errors)
            ? graded.errors.map((e) => e.type).filter(Boolean)
            : [],
        },
      });
    } catch (err) {
      console.error('[GRADE_WRITING_CLIENT_ERROR]:', err);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setWritingError(
        isTimeout
          ? 'Grading timed out. Please try again.'
          : 'Network error while grading. Please try again.'
      );
      return;
    } finally {
      clearTimeout(timeoutId);
      setIsGradingWriting(false);
    }

    if (graded) {
      try {
        if (graded.passed) {
          setCorrectCount(1);
          sounds.playSuccess();
        } else {
          sounds.playError();
          if (graded.correctedLithuanian) {
            const promptTitle =
              module.cefr === 'A1' && exercise.writingPrompt.titleEn
                ? exercise.writingPrompt.titleEn
                : exercise.writingPrompt.title;
            const promptInstructions =
              module.cefr === 'A1' && exercise.writingPrompt.instructionsEn
                ? exercise.writingPrompt.instructionsEn
                : exercise.writingPrompt.instructions;
            addMistake({
              id: `${module.id}_${node.id}_${exercise.id}`,
              exercisePrompt: `${promptTitle}: ${promptInstructions}`,
              exerciseType: 'writing',
              correctAnswer: graded.correctedLithuanian,
              userAnswer: writingText.trim(),
              explanation: graded.examinerNote || exercise.explanation,
              audioText: graded.correctedLithuanian,
            });
          }
        }
      } catch (sideEffectErr) {
        console.warn('[GRADE_WRITING_SIDE_EFFECT_NOTICE]:', sideEffectErr);
      }
    }
  };

  const handleNext = async () => {
    if (isSavingProgress) return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (currentIdx + 1 < totalExercises) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption('');
      setTypedAnswer('');
      setBuiltWordIndices([]);
      setSubmitted(false);
      setIsCorrect(false);
      setDiacriticMismatch(false);
      setRagExplanation(null);
      setAudioPlaysUsed(0);
      setIsAudioPlaying(false);
    } else {
      const score =
        finalScoreOverride !== null
          ? finalScoreOverride
          : Math.round((correctCount / totalExercises) * 100);
      const passed = score >= node.passThreshold;
      const xpAwarded = (passed ? node.xpReward : 10) + comboBonusXp;

      setIsSavingProgress(true);
      setSaveError(null);
      try {
        await onComplete({
          moduleId: module.id,
          nodeId: node.id,
          nodeType: node.nodeType,
          score,
          passed,
          xpAwarded,
          comboBonusXp,
        });
        if (user?.uid) {
          setGuestResultSaved(true);
        }
        lessonCompletedRef.current = true;
        void logEvent({
          eventType: 'LESSON_COMPLETE',
          metadata: {
            moduleId: module.id,
            nodeId: node.id,
            nodeType: node.nodeType,
            cefr: module.cefr,
            score,
            passed,
            elapsedMs: Math.max(0, Date.now() - lessonStartMsRef.current),
          },
        });
        setFinished(true);
      } catch (err) {
        console.error('[NODE_FINISH_SAVE_ERROR]:', err);
        setSaveError(
          (err as Error)?.message ||
            'Could not save progress to Firestore. Please try again.'
        );
      } finally {
        setIsSavingProgress(false);
      }
    }
  };

  const handleRetry = () => {
    lessonStartMsRef.current = Date.now();
    lessonCompletedRef.current = false;
    lessonAbandonedRef.current = false;
    setCurrentIdx(0);
    setSelectedOption('');
    setTypedAnswer('');
    setBuiltWordIndices([]);
    setSubmitted(false);
    setIsCorrect(false);
    setDiacriticMismatch(false);
    setCorrectCount(0);
    setComboStreak(0);
    setComboBonusXp(0);
    setFinished(false);
    setGuestResultSaved(false);
    setFinalScoreOverride(null);
    setRagExplanation(null);
    setAudioPlaysUsed(0);
    setIsAudioPlaying(false);
    setWritingText('');
    setWritingGrade(null);
    setWritingError(null);
    setSecondsLeft(node.timedMinutes ? node.timedMinutes * 60 : null);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const finalScore =
    finalScoreOverride !== null
      ? finalScoreOverride
      : Math.round((correctCount / totalExercises) * 100);
  const finalPassed = finalScore >= node.passThreshold;
  const totalXpEarned = (finalPassed ? node.xpReward : 10) + comboBonusXp;

  // If a guest signs in from the post-lesson summary screen, persist their completed result immediately
  useEffect(() => {
    if (!finished || !user?.uid || guestResultSaved) return;
    setGuestResultSaved(true);
    void Promise.resolve(
      onComplete({
        moduleId: module.id,
        nodeId: node.id,
        nodeType: node.nodeType,
        score: finalScore,
        passed: finalPassed,
        xpAwarded: totalXpEarned,
        comboBonusXp,
      })
    ).catch((err) => {
      console.error('[GUEST_SIGNIN_SAVE_ERROR]:', err);
    });
  }, [
    finished,
    user?.uid,
    guestResultSaved,
    onComplete,
    module.id,
    node.id,
    node.nodeType,
    finalScore,
    finalPassed,
    totalXpEarned,
    comboBonusXp,
  ]);

  const writingWordCount = writingText.trim()
    ? writingText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-white sm:bg-slate-900/60 sm:backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-xl bg-white sm:border sm:border-slate-200/80 rounded-none sm:rounded-3xl sm:shadow-2xl overflow-hidden flex flex-col min-h-[100dvh] h-[100dvh] sm:min-h-0 sm:h-auto sm:max-h-[92vh]">
        {/* Top Bar */}
        <div className="px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:pt-4 pb-3.5 border-b border-slate-200/80 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                node.nodeType === 'checkpoint'
                  ? 'bg-amber-50 text-amber-600 border border-amber-200'
                  : 'bg-emerald-50 text-[#059669] border border-emerald-200/80'
              }`}
            >
              <NodeIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                  {module.cefr} • Unit {module.order}
                </span>
                <span className="text-xs font-bold text-slate-900 truncate">
                  {node.titleLt}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">{node.titleEn}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {comboStreak >= 3 && !finished && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 tabular-nums">
                <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {comboStreak}x
              </span>
            )}
            {secondsLeft !== null && !finished && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg border ${
                  secondsLeft <= 60
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {formatTimer(secondsLeft)}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                emitLessonAbandon();
                onClose();
              }}
              aria-label="Close lesson"
              className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Progress Track */}
        {!finished && (
          <div className="px-4 sm:px-6 pt-3 pb-3 bg-white border-b border-slate-100 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1.5">
              <span>
                Task {currentIdx + 1} of {totalExercises}
              </span>
              <span className="tabular-nums">Pass: {node.passThreshold}%</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isWritingFailed
                    ? 'bg-rose-500'
                    : node.nodeType === 'checkpoint'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Scrollable Body (pb-8 ensures footer never clips feedback text) */}
        <div className="p-4 sm:p-6 pb-8 overflow-y-auto flex-1 min-h-0">
          {finished ? (
            <div className="py-4 text-center">
              <div
                className={`w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center ${
                  finalPassed
                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                    : 'bg-amber-50 text-amber-600 border border-amber-200'
                }`}
              >
                {finalPassed ? (
                  node.nodeType === 'checkpoint' ? (
                    <Crown className="w-7 h-7 text-amber-500" />
                  ) : (
                    <Award className="w-7 h-7" />
                  )
                ) : (
                  <AlertTriangle className="w-7 h-7" />
                )}
              </div>

              <h3 className="text-xl font-bold text-slate-900">
                {finalPassed
                  ? node.nodeType === 'checkpoint'
                    ? 'Skyriaus patikra išlaikyta!'
                    : 'Užduotis atlikta!'
                  : 'Beveik! Bandykite dar kartą'}
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                {finalPassed
                  ? `You scored ${finalScore}% and unlocked the next step on your path.`
                  : `You scored ${finalScore}%. Reach ${node.passThreshold}% to unlock the next node.`}
              </p>

              <div className="mt-5 grid grid-cols-3 gap-2.5 max-w-sm mx-auto">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Score</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {finalScore}%
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Combo XP</div>
                  <div className="text-lg font-bold text-amber-600 tabular-nums mt-0.5">
                    +{comboBonusXp}
                  </div>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">Total XP</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                    +{totalXpEarned}
                  </div>
                </div>
              </div>

              {/* Actionable Sign-In Prompt for Guests on Summary Screen */}
              {!authLoading && !user && (
                <div className="mt-5 max-w-sm mx-auto rounded-2xl bg-slate-50 border border-slate-200/80 p-4 text-left flex flex-col gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Save your NŠA progress permanently
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      Sign in to sync your completed lessons, streaks, and XP across devices.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setShowAuthModal(true);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                </div>
              )}

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5 pb-[env(safe-area-inset-bottom)]">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Practice Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Continue Path</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Grammar Topic Pill */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <BookOpen className="w-3 h-3 text-emerald-600" />
                  <span>{exercise.grammarTopic}</span>
                </div>
                {node.hideHints && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/80">
                    Boss Exam • No Hints
                  </span>
                )}
              </div>

              {/* Prompt (A1-first English headline + LT immersion subtitle; A2 keeps LT primary) */}
              <div>
                {module.cefr === 'A1' && exercise.promptEn ? (
                  <>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                      {exercise.promptEn}
                    </h3>
                    <p className="text-xs sm:text-sm font-medium text-emerald-700 mt-1">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 mr-1.5 align-middle">
                        LT
                      </span>
                      <span className="align-middle">{exercise.promptLt}</span>
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                      {exercise.promptLt}
                    </h3>
                    {exercise.promptEn && (
                      <p className="text-xs sm:text-sm font-medium text-slate-600 mt-1">
                        {exercise.promptEn}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Task-Mode Pill for Reading vs. Listening clarity */}
              {exercise.type === 'reading' && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-[#059669]">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Skaitymas • Reading Comprehension</span>
                </div>
              )}
              {exercise.type === 'listening' && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 text-[11px] font-semibold text-slate-700">
                  <Headphones className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span>Klausymas • NŠA Listening (Max 2 Plays)</span>
                </div>
              )}

              {/* Audio Player (Vocab audio_match OR NŠA 2-play listening) */}
              {(exercise.type === 'audio_match' || exercise.type === 'listening') &&
                exercise.audioTextLt && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                      <div className="flex items-center gap-3 w-full sm:w-auto">
                        <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Headphones className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {exercise.type === 'listening'
                              ? 'NŠA Listening Audio'
                              : 'Listen & Recognize'}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {maxPlays !== null
                              ? audioPlaysUsed >= maxPlays
                                ? `Attempt ${maxPlays} of ${maxPlays} (Limit reached)`
                                : `Attempt ${Math.min(
                                    audioPlaysUsed + (isAudioPlaying ? 0 : 1),
                                    maxPlays
                                  )} of ${maxPlays}`
                              : 'Tap to hear standard Lithuanian pronunciation'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePlayAudio()}
                        disabled={!canPlayAudio}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                      >
                        {isAudioPlaying ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Playing...</span>
                          </>
                        ) : maxPlays !== null && audioPlaysUsed >= maxPlays ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>2/2 Plays Used</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4" />
                            <span>
                              {maxPlays !== null
                                ? audioPlaysUsed === 0
                                  ? 'Play (1/2)'
                                  : 'Replay (2/2)'
                                : 'Play Audio'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Compact Speed Selector (hidden on Boss/Checkpoint listening exams) */}
                    {!(node.hideHints && exercise.type === 'listening') && (
                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 flex-wrap">
                        <span className="text-[11px] font-medium text-slate-500">
                          Playback speed
                        </span>
                        <div
                          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white border border-slate-200/90"
                          role="group"
                          aria-label="Audio playback speed"
                        >
                          {(
                            [
                              { id: 'slow', label: 'Slow' },
                              { id: 'normal', label: 'Normal' },
                              { id: 'fast', label: 'Fast' },
                            ] as const
                          ).map((preset) => {
                            const active = audioSpeed === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setAudioSpeed(preset.id);
                                  if (audioRef.current) {
                                    audioRef.current.playbackRate = AUDIO_SPEED_RATES[preset.id];
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors duration-150 cursor-pointer ${
                                  active
                                    ? 'bg-[#059669] text-white'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              {(exercise.type === 'audio_match' || exercise.type === 'listening') &&
                audioError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 px-1">
                    {audioError}
                  </p>
                )}

              {/* NŠA Reading Comprehension Card */}
              {exercise.readingCard && (
                <div className="space-y-1.5">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="border-b border-slate-200/80 pb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-900">
                          {exercise.readingCard.header}
                        </div>
                        {exercise.readingCard.subHeader && (
                          <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                            {exercise.readingCard.subHeader}
                          </div>
                        )}
                      </div>

                      {!node.hideHints && (
                        <button
                          type="button"
                          disabled={isAudioPlaying}
                          onClick={() => {
                            const formattedLines = exercise.readingCard!.bodyLines.map((line) =>
                              line.replace(/:\s*/g, ' — ')
                            );
                            const script = [
                              'Skaitykime kartu',
                              exercise.readingCard!.header,
                              ...formattedLines,
                            ].join('. ');
                            void handlePlayAudio(script);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200/90 text-slate-700 text-xs font-semibold transition-colors duration-150 disabled:opacity-50 cursor-pointer shrink-0"
                          title="Listen to Lithuanian pronunciation"
                        >
                          {isAudioPlaying ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#059669]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-[#059669]" />
                          )}
                          <span>{isAudioPlaying ? 'Playing...' : 'Listen'}</span>
                        </button>
                      )}
                    </div>
                    <div className="space-y-1 text-sm text-slate-800 leading-relaxed">
                      {exercise.readingCard.bodyLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                    {exercise.readingCard.footer && (
                      <div className="pt-1.5 border-t border-slate-200/60 text-xs font-medium text-slate-500">
                        {exercise.readingCard.footer}
                      </div>
                    )}
                  </div>
                  {exercise.type === 'reading' && audioError && (
                    <p role="alert" className="text-xs font-medium text-rose-600 px-1">
                      {audioError}
                    </p>
                  )}
                </div>
              )}

              {/* Sentence with blank */}
              {exercise.sentenceWithBlank && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-4 py-3.5 space-y-2">
                  <div className="text-sm sm:text-base font-semibold text-slate-900">
                    {exercise.sentenceWithBlank}
                  </div>
                  {exercise.sentenceTranslationEn && !node.hideHints && (
                    <div className="pt-2 border-t border-slate-200/70 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 mr-1.5 align-middle">
                        EN
                      </span>
                      <span className="align-middle">{exercise.sentenceTranslationEn}</span>
                    </div>
                  )}
                </div>
              )}

              {/* NODE 4 PRODUCTION: WRITING TASK */}
              {exercise.type === 'writing' && exercise.writingPrompt ? (
                <div className="space-y-3">
                  {/* Task Instructions (A1-first bilingual) */}
                  <div className="space-y-1">
                    {module.cefr === 'A1' && exercise.writingPrompt.instructionsEn ? (
                      <>
                        <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
                          {exercise.writingPrompt.instructionsEn}
                        </p>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {exercise.writingPrompt.instructions}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {exercise.writingPrompt.instructions}
                      </p>
                    )}
                  </div>

                  <ul className="space-y-2 bg-slate-50 border border-slate-200/70 rounded-xl p-3.5">
                    {exercise.writingPrompt.bulletPoints.map((bp, i) => {
                      const enBullet = exercise.writingPrompt?.bulletPointsEn?.[i];
                      return (
                        <li key={i} className="text-xs text-slate-700 flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          {module.cefr === 'A1' && enBullet ? (
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 leading-snug">
                                {enBullet}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                {bp}
                              </div>
                            </div>
                          ) : (
                            <span>{bp}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {/* Guided Starter Template (Fill in the brackets) */}
                  {exercise.writingPrompt.starterTemplateLt && !node.hideHints && (
                    <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          Starter Template (Fill in the brackets)
                        </span>
                        <button
                          type="button"
                          disabled={submitted || isGradingWriting}
                          onClick={() => {
                            const template = exercise.writingPrompt?.starterTemplateLt;
                            if (!template) return;
                            setWritingText((prev) =>
                              prev.trim() ? `${prev.trimEnd()}\n${template}` : template
                            );
                            requestAnimationFrame(() => {
                              textareaRef.current?.focus();
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300/80 text-[#059669] text-[11px] font-semibold transition-colors duration-150 disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          Insert Starter
                        </button>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                        {exercise.writingPrompt.starterTemplateLt}
                      </p>
                      {exercise.writingPrompt.starterTemplateEn && (
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {exercise.writingPrompt.starterTemplateEn}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-emerald-600" />
                      Your response
                    </span>
                    <span
                      className={`font-bold tabular-nums px-2 py-0.5 rounded-md ${
                        writingWordCount >= exercise.writingPrompt.minWords &&
                        writingWordCount <= exercise.writingPrompt.maxWords
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {writingWordCount} / {exercise.writingPrompt.minWords}–
                      {exercise.writingPrompt.maxWords} words
                    </span>
                  </div>

                  <textarea
                    ref={textareaRef}
                    rows={5}
                    disabled={submitted || isGradingWriting}
                    value={writingText}
                    onChange={(e) => setWritingText(e.target.value)}
                    placeholder={
                      module.cefr === 'A1'
                        ? 'Write your response in Lithuanian (use the letter bar below for ą, č, ę, ė, į, š, ų, ū, ž)...'
                        : 'Rašykite čia bendrine lietuvių kalba... (Write in standard Lithuanian)'
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 disabled:bg-slate-50"
                  />

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <span className="text-[11px] font-medium text-slate-600">
                      Tap to insert Lithuanian letters (↑ for capitals):
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80">
                      Diacritics Required
                    </span>
                  </div>

                  <DiacriticQuickBar
                    onInsert={handleInsertDiacritic}
                    disabled={submitted || isGradingWriting}
                  />

                  {writingError && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{writingError}</span>
                    </div>
                  )}

                  {writingGrade && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {writingGrade.passed ? 'Writing Passed' : 'Keep Practicing'}
                          </div>
                          <p className="text-xs text-slate-600">{writingGrade.examinerNote}</p>
                        </div>
                        <div className="text-xl font-bold text-slate-900 tabular-nums shrink-0">
                          {writingGrade.overallScore}/100
                        </div>
                      </div>

                      {writingGrade.errors?.length > 0 && (
                        <div className="space-y-1.5">
                          {writingGrade.errors.slice(0, 3).map((err, i) => (
                            <div
                              key={i}
                              className="rounded-xl bg-white border border-amber-200/80 p-2.5 text-xs space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                                <span className="line-through text-slate-500">{err.original}</span>
                                <ArrowRight className="w-3 h-3 text-slate-400" />
                                <span className="text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded">
                                  {err.correction}
                                </span>
                              </div>
                              <p className="text-slate-600">{err.reason}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3 text-xs space-y-1">
                        <div className="font-bold uppercase tracking-wider text-emerald-700 text-[10px]">
                          Corrected Bendrinė lietuvių kalba
                        </div>
                        <p className="text-slate-900 leading-relaxed">
                          {writingGrade.correctedLithuanian}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              ) : exercise.type === 'typing' ? (
                /* TYPING EXERCISE WITH DIACRITIC QUICK-BAR */
                <div className="space-y-2.5">
                  <input
                    ref={inputRef}
                    type="text"
                    value={typedAnswer}
                    disabled={submitted}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !submitted && typedAnswer.trim()) {
                        handleCheck();
                      }
                    }}
                    placeholder={
                      module.cefr === 'A1'
                        ? 'Type your Lithuanian answer here (use the letter bar below for ą, č, ę, ė, į, š, ų, ū, ž)...'
                        : 'Įrašykite atsakymą bendrine lietuvių kalba... (Type in standard Lithuanian)'
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 disabled:bg-slate-50"
                  />
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <span className="text-[11px] font-medium text-slate-600">
                      Tap to insert Lithuanian letters (↑ for capitals):
                    </span>
                    {exercise.strictDiacritics && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80">
                        Diacritics Required
                      </span>
                    )}
                  </div>
                  <DiacriticQuickBar onInsert={handleInsertDiacritic} disabled={submitted} />
                  {exercise.hint && !node.hideHints && !submitted && (
                    <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3 py-2 text-xs font-medium text-amber-900 leading-relaxed">
                      <span className="font-bold">
                        {exercise.strictDiacritics ? 'Diacritic Hint: ' : 'Hint: '}
                      </span>
                      <span>{exercise.hint}</span>
                    </div>
                  )}
                </div>
              ) : exercise.type === 'sentence_builder' ? (
                /* SENTENCE BUILDER */
                <div className="space-y-3">
                  <div className="min-h-[60px] rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-3 flex flex-wrap gap-1.5 items-center">
                    {builtWordIndices.length === 0 ? (
                      <span className="text-xs text-slate-400">
                        Tap words below to assemble the Lithuanian sentence...
                      </span>
                    ) : (
                      builtWordIndices.map((wordIdx, pos) => (
                        <button
                          key={`${wordIdx}-${pos}`}
                          type="button"
                          disabled={submitted}
                          onClick={() =>
                            setBuiltWordIndices((prev) => prev.filter((_, i) => i !== pos))
                          }
                          className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition cursor-pointer disabled:opacity-75"
                        >
                          {shuffledWordBank[wordIdx]}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {shuffledWordBank.map((word, idx) => {
                      const used = builtWordIndices.includes(idx);
                      return (
                        <button
                          key={`${word}-${idx}`}
                          type="button"
                          disabled={submitted || used}
                          onClick={() => setBuiltWordIndices((prev) => [...prev, idx])}
                          className={`px-3.5 py-2 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                            used
                              ? 'bg-slate-100 border-slate-200 text-slate-300 cursor-default'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-500 hover:bg-emerald-50/50'
                          }`}
                        >
                          {word}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* MULTIPLE CHOICE / CASE MATCH / READING / LISTENING / AUDIO MATCH */
                <div className="space-y-2">
                  {shuffledOptions.map((opt) => {
                    const isSelected = selectedOption === opt;
                    const isRightOpt = submitted && opt === exercise.correctAnswer;
                    const isWrongSelected = submitted && isSelected && !isCorrect;

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        onClick={() => setSelectedOption(opt)}
                        className={`w-full min-h-[44px] text-left px-4 py-3 rounded-xl border text-sm font-medium transition cursor-pointer flex items-center justify-between gap-2 ${
                          isRightOpt
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold'
                            : isWrongSelected
                            ? 'bg-rose-50 border-rose-400 text-rose-950 font-semibold'
                            : isSelected
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 hover:border-emerald-400 text-slate-800'
                        }`}
                      >
                        <span>{opt}</span>
                        {isRightOpt && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        {isWrongSelected && (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Feedback Panel (Non-writing exercises) */}
              {submitted && exercise.type !== 'writing' && (
                <div
                  className={`rounded-2xl p-4 border space-y-2 ${
                    isCorrect
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-start gap-2 font-bold text-sm">
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>Teisingai! • Correct!</span>
                        </>
                      ) : diacriticMismatch ? (
                        <>
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>Check Lithuanian diacritics (ą, č, ę, ė, į, š, ų, ū, ž) — Patikrinkite diakritinius ženklus.</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>Correct answer (Teisingas atsakymas): {exercise.correctAnswer}</span>
                        </>
                      )}
                    </div>

                    {isCorrect && comboStreak >= 3 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-md shrink-0">
                        <Flame className="w-3 h-3 text-amber-600 fill-amber-500" />
                        +5 Combo XP
                      </span>
                    )}
                  </div>

                  <p className={`text-xs leading-relaxed ${isCorrect ? 'text-emerald-900/90' : 'text-rose-900/90'}`}>
                    {exercise.explanation}
                  </p>

                  {exercise.explanationEn && (
                    <p className={`text-xs leading-relaxed ${isCorrect ? 'text-emerald-950' : 'text-rose-950'}`}>
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/80 text-slate-700 border border-slate-200/80 mr-1.5 align-middle">
                        EN
                      </span>
                      <span className="align-middle">{exercise.explanationEn}</span>
                    </p>
                  )}

                  {exercise.type === 'listening' && exercise.audioTextLt && (
                    <div
                      className={`pt-2.5 border-t space-y-1.5 text-xs ${
                        isCorrect ? 'border-emerald-200/80' : 'border-rose-200/80'
                      }`}
                    >
                      <div
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          isCorrect ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                      >
                        Audio Transcript
                      </div>
                      <p className="leading-relaxed">
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-800 mr-1.5 align-middle">
                          LT
                        </span>
                        <span className="align-middle">{exercise.audioTextLt}</span>
                      </p>
                      {exercise.audioTranscriptEn && (
                        <p className="leading-relaxed">
                          <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/80 text-slate-700 border border-slate-200/80 mr-1.5 align-middle">
                            EN
                          </span>
                          <span className="align-middle">{exercise.audioTranscriptEn}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {!isCorrect && (isLoadingRag || ragExplanation) && (
                    <div className="pt-2.5 border-t border-rose-200/80">
                      {isLoadingRag ? (
                        <div className="inline-flex items-center gap-1.5 text-xs text-rose-900/80">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                          <span>Loading Grammar Tip...</span>
                        </div>
                      ) : ragExplanation ? (
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rose-700">
                            <Sparkles className="w-3 h-3" />
                            <span>Grammar Tip</span>
                          </div>
                          <p className="text-xs text-rose-950 leading-relaxed">
                            {ragExplanation}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        {!finished && (
          <div className="px-4 sm:px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-200/80 bg-white flex flex-col gap-2 shrink-0">
            {saveError && user && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
            {exercise.type === 'writing' ? (
              !submitted ? (
                <button
                  type="button"
                  onClick={handleGradeWriting}
                  disabled={isGradingWriting || writingWordCount < 5}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                >
                  {isGradingWriting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Grading Writing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Submit &amp; Grade</span>
                    </>
                  )}
                </button>
              ) : writingGrade && !writingGrade.passed ? (
                <div className="w-full sm:w-auto flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingProgress}
                    onClick={handleNext}
                    className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    {isSavingProgress ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Continue</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setFinalScoreOverride(null);
                      setWritingError(null);
                      requestAnimationFrame(() => textareaRef.current?.focus());
                    }}
                    className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    <span>Edit &amp; Retry</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSavingProgress}
                  onClick={handleNext}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                >
                  {isSavingProgress ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving Progress...</span>
                    </>
                  ) : (
                    <>
                      <span>Finish Lesson</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              )
            ) : !submitted ? (
              <button
                type="button"
                onClick={handleCheck}
                disabled={
                  exercise.type === 'typing'
                    ? !typedAnswer.trim()
                    : exercise.type === 'sentence_builder'
                    ? builtWordIndices.length === 0
                    : !selectedOption
                }
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-semibold transition-colors duration-150 cursor-pointer"
              >
                Check Answer
              </button>
            ) : (
              <button
                type="button"
                disabled={isSavingProgress}
                onClick={handleNext}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
              >
                {isSavingProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Progress...</span>
                  </>
                ) : (
                  <>
                    <span>{currentIdx + 1 < totalExercises ? 'Continue' : 'Finish Lesson'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
            </div>
          </div>
        )}
      </div>
    </div>
    <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
    </>
  );
};
