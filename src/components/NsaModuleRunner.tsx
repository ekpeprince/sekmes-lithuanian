'use client';

import React, { useState, useEffect, useRef } from 'react';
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
} from 'lucide-react';
import {
  NsaModule,
  evaluateExerciseAnswer,
} from '@/data/curriculum-a1-a2';
import { DiacriticQuickBar } from '@/components/DiacriticQuickBar';
import { sounds } from '@/lib/audio';

interface NsaModuleRunnerProps {
  module: NsaModule;
  onClose: () => void;
  onComplete: (result: { moduleId: string; score: number; passed: boolean }) => void;
}

export const NsaModuleRunner: React.FC<NsaModuleRunnerProps> = ({
  module,
  onClose,
  onComplete,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [diacriticMismatch, setDiacriticMismatch] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  // RAG Mistake Explanation state
  const [ragExplanation, setRagExplanation] = useState<string | null>(null);
  const [ragSources, setRagSources] = useState<string[]>([]);
  const [isLoadingRag, setIsLoadingRag] = useState(false);

  // Optional exam countdown timer (mod-12)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    module.timedMinutes ? module.timedMinutes * 60 : null
  );

  const inputRef = useRef<HTMLInputElement>(null);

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

  const exercise = module.exercises[currentIdx];
  const totalExercises = module.exercises.length;
  const progressPct = Math.round(((currentIdx + (submitted ? 1 : 0)) / totalExercises) * 100);

  const handleInsertDiacritic = (char: string) => {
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
    setRagSources([]);
    try {
      const res = await fetch('/api/tutor/explain-mistake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cefr: module.cefr,
          moduleId: module.id,
          grammarTopic: exercise.grammarTopic,
          prompt: `${exercise.promptLt} (${exercise.promptEn})`,
          sentence: exercise.sentenceWithBlank || undefined,
          userAnswer,
          correctAnswer: exercise.correctAnswer,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.explanation) {
          setRagExplanation(data.explanation);
          setRagSources(Array.isArray(data.sources) ? data.sources : []);
        }
      }
    } catch {
      // Fallback to built-in curated explanation
    } finally {
      setIsLoadingRag(false);
    }
  };

  const handleCheck = () => {
    if (submitted) return;
    const answer = exercise.type === 'typing' ? typedAnswer : selectedOption;
    if (!answer.trim()) return;

    const evaluation = evaluateExerciseAnswer(answer, exercise);
    setSubmitted(true);
    setIsCorrect(evaluation.isCorrect);
    setDiacriticMismatch(evaluation.diacriticMismatch);

    if (evaluation.isCorrect) {
      setCorrectCount((prev) => prev + 1);
      sounds.playSuccess();
    } else {
      sounds.playError();
      void fetchRagExplanation(answer);
    }
  };

  const handleNext = () => {
    if (currentIdx + 1 < totalExercises) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption('');
      setTypedAnswer('');
      setSubmitted(false);
      setIsCorrect(false);
      setDiacriticMismatch(false);
      setRagExplanation(null);
      setRagSources([]);
    } else {
      const finalScore = Math.round((correctCount / totalExercises) * 100);
      const passed = finalScore >= module.passThreshold;
      setFinished(true);
      onComplete({ moduleId: module.id, score: finalScore, passed });
    }
  };

  const handleRetry = () => {
    setCurrentIdx(0);
    setSelectedOption('');
    setTypedAnswer('');
    setSubmitted(false);
    setIsCorrect(false);
    setDiacriticMismatch(false);
    setCorrectCount(0);
    setFinished(false);
    setRagExplanation(null);
    setRagSources([]);
    setSecondsLeft(module.timedMinutes ? module.timedMinutes * 60 : null);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const finalScore = Math.round((correctCount / totalExercises) * 100);
  const finalPassed = finalScore >= module.passThreshold;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Bar */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                {module.cefr}
              </span>
              <span className="text-xs font-semibold text-slate-500 truncate">
                {module.titleLt}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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
              onClick={onClose}
              aria-label="Close module"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Progress Track */}
        {!finished && (
          <div className="px-4 sm:px-6 pt-3 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1.5">
              <span>
                Task {currentIdx + 1} of {totalExercises}
              </span>
              <span className="tabular-nums">Pass: {module.passThreshold}%</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-6 pb-8 overflow-y-auto flex-1">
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
                  <Award className="w-7 h-7" />
                ) : (
                  <AlertTriangle className="w-7 h-7" />
                )}
              </div>

              <h3 className="text-xl font-bold text-slate-900">
                {finalPassed ? 'Modulis išlaikytas!' : 'Beveik! Bandykite dar kartą'}
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                {finalPassed
                  ? `You scored ${finalScore}% (${correctCount}/${totalExercises}) and unlocked the next NŠA module.`
                  : `You scored ${finalScore}% (${correctCount}/${totalExercises}). Reach ${module.passThreshold}% to unlock the next module.`}
              </p>

              <div className="mt-5 grid grid-cols-3 gap-2.5 max-w-sm mx-auto">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Score</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {finalScore}%
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Required</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {module.passThreshold}%
                  </div>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">Reward</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                    +{finalPassed ? module.xpReward : 10} XP
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Practice Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Back to Curriculum</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Grammar Tag */}
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                <BookOpen className="w-3 h-3 text-emerald-600" />
                <span>{exercise.grammarTopic}</span>
              </div>

              {/* Prompt */}
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {exercise.promptLt}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">{exercise.promptEn}</p>
              </div>

              {/* NŠA Reading Comprehension Card */}
              {exercise.readingCard && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="border-b border-slate-200/80 pb-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      {exercise.readingCard.header}
                    </div>
                    {exercise.readingCard.subHeader && (
                      <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                        {exercise.readingCard.subHeader}
                      </div>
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
              )}

              {/* Sentence with blank */}
              {exercise.sentenceWithBlank && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-4 py-3.5 text-sm sm:text-base font-semibold text-slate-900">
                  {exercise.sentenceWithBlank}
                </div>
              )}

              {/* Typing Exercise with Diacritic Quick-Bar */}
              {exercise.type === 'typing' ? (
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
                    placeholder="Įrašykite atsakymą bendrine lietuvių kalba..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 disabled:bg-slate-50"
                  />
                  <DiacriticQuickBar
                    onInsert={handleInsertDiacritic}
                    disabled={submitted}
                  />
                  {exercise.hint && !submitted && (
                    <p className="text-xs text-slate-500">Hint: {exercise.hint}</p>
                  )}
                </div>
              ) : (
                /* Multiple Choice / Case Match / Reading Options */
                <div className="space-y-2">
                  {(exercise.options || []).map((opt) => {
                    const isSelected = selectedOption === opt;
                    const isRightOpt = submitted && opt === exercise.correctAnswer;
                    const isWrongSelected = submitted && isSelected && !isCorrect;

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        onClick={() => setSelectedOption(opt)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition cursor-pointer flex items-center justify-between gap-2 ${
                          isRightOpt
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold'
                            : isWrongSelected
                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                            : isSelected
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 hover:border-emerald-400 text-slate-800'
                        }`}
                      >
                        <span>{opt}</span>
                        {isRightOpt && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        {isWrongSelected && <XCircle className="w-4 h-4 text-amber-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Feedback Panel */}
              {submitted && (
                <div
                  className={`rounded-2xl p-4 border space-y-2 ${
                    isCorrect
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50/70 border-amber-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Teisingai!</span>
                      </>
                    ) : diacriticMismatch ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Patikrinkite diakritinius ženklus (ą, č, ę, ė, į, š, ų, ū, ž)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Teisingas atsakymas: {exercise.correctAnswer}</span>
                      </>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {exercise.explanation}
                  </p>

                  {/* RAG-Grounded Grammar Explanation on Wrong Answers */}
                  {!isCorrect && (
                    <div className="pt-2 border-t border-amber-200/70">
                      {isLoadingRag ? (
                        <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                          <span>Retrieving NŠA grammar rule...</span>
                        </div>
                      ) : ragExplanation ? (
                        <div className="space-y-1.5">
                          <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                            <Sparkles className="w-3 h-3" />
                            <span>Aistė&apos;s Note</span>
                          </div>
                          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {ragExplanation}
                          </p>
                          {ragSources.length > 0 && (
                            <p className="text-[10px] text-slate-500">
                              Sources: {ragSources.join(' • ')}
                            </p>
                          )}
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
          <div className="px-4 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-2 shrink-0">
            {!submitted ? (
              <button
                type="button"
                onClick={handleCheck}
                disabled={
                  exercise.type === 'typing' ? !typedAnswer.trim() : !selectedOption
                }
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold transition cursor-pointer"
              >
                Check Answer
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>{currentIdx + 1 < totalExercises ? 'Continue' : 'Finish Module'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
