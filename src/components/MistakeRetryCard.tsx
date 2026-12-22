'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
import type { MistakeItem } from '@/types/lesson';
import { AudioSpeaker } from '@/components/AudioSpeaker';
import { DiacriticQuickBar } from '@/components/DiacriticQuickBar';
import { sounds } from '@/lib/audio';

interface MistakeRetryCardProps {
  mistake: MistakeItem;
  onResolve: (id: string) => void;
}

type RetryStatus = 'idle' | 'wrong' | 'diacritic_mismatch' | 'correct';

const LITHUANIAN_DIACRITIC_MAP: Record<string, string> = {
  ą: 'a',
  č: 'c',
  ę: 'e',
  ė: 'e',
  į: 'i',
  š: 's',
  ų: 'u',
  ū: 'u',
  ž: 'z',
};

function normalizeAnswer(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/g, '')
    .trim()
    .toLowerCase();
}

function stripLithuanianDiacritics(text: string): string {
  return text.replace(/[ąčęėįšųūž]/g, (ch) => LITHUANIAN_DIACRITIC_MAP[ch] ?? ch);
}

function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildFirstLetterHint(answer: string): string {
  return answer
    .trim()
    .split(/\s+/)
    .map((token) => {
      let seenLetter = false;
      return Array.from(token)
        .map((ch) => {
          if (/\p{L}/u.test(ch)) {
            if (!seenLetter) {
              seenLetter = true;
              return ch;
            }
            return '_';
          }
          return ch;
        })
        .join('');
    })
    .join(' ');
}

export const MistakeRetryCard: React.FC<MistakeRetryCardProps> = ({
  mistake,
  onResolve,
}) => {
  const isMultipleChoice = Boolean(
    mistake.options &&
      mistake.options.length >= 2 &&
      mistake.options.includes(mistake.correctAnswer)
  );

  const shuffledOptions = useMemo(() => {
    if (!isMultipleChoice || !mistake.options) return [];
    return deterministicShuffle(mistake.options, mistake.id);
  }, [isMultipleChoice, mistake.options, mistake.id]);

  const useTextarea =
    mistake.exerciseType === 'writing' || mistake.correctAnswer.length > 60;

  const [selectedOption, setSelectedOption] = useState<string>('');
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [status, setStatus] = useState<RetryStatus>('idle');
  const [showHint, setShowHint] = useState<boolean>(false);
  const [isRevealed, setIsRevealed] = useState<boolean>(false);

  const allowAudioBeforeSolve = Boolean(
    mistake.audioText &&
      (mistake.exerciseType === 'audio_match' || mistake.exerciseType === 'listening')
  );
  const showAudioSpeaker = Boolean(
    mistake.audioText && (allowAudioBeforeSolve || status === 'correct' || isRevealed)
  );

  const firstLetterHint = useMemo(
    () => buildFirstLetterHint(mistake.correctAnswer),
    [mistake.correctAnswer]
  );

  const handleCheckMultipleChoice = () => {
    if (!selectedOption || isRevealed || status === 'correct') return;
    if (selectedOption === mistake.correctAnswer) {
      sounds.playSuccess();
      setStatus('correct');
      setIsRevealed(false);
    } else {
      sounds.playError();
      setStatus('wrong');
    }
  };

  const handleCheckTyped = () => {
    if (!typedAnswer.trim() || isRevealed || status === 'correct') return;
    const normUser = normalizeAnswer(typedAnswer);
    const normCorrect = normalizeAnswer(mistake.correctAnswer);

    if (normUser === normCorrect) {
      sounds.playSuccess();
      setStatus('correct');
      setIsRevealed(false);
      return;
    }

    if (stripLithuanianDiacritics(normUser) === stripLithuanianDiacritics(normCorrect)) {
      sounds.playError();
      setStatus('diacritic_mismatch');
      return;
    }

    sounds.playError();
    setStatus('wrong');
  };

  const handleResetAttempt = () => {
    setSelectedOption('');
    setStatus('idle');
    setIsRevealed(false);
  };

  const handleHideAndRetry = () => {
    setIsRevealed(false);
    setSelectedOption('');
    setStatus('idle');
  };

  const handleInsertDiacritic = (char: string) => {
    if (status === 'correct' || isRevealed) return;
    setTypedAnswer((prev) => prev + char);
    if (status === 'wrong' || status === 'diacritic_mismatch') {
      setStatus('idle');
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-4">
      {/* Header Row: Prompt + Audio (spoiler-guarded) */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2 flex-1 min-w-0">
          <div className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
            {mistake.exercisePrompt}
          </div>

          {mistake.userAnswer && (
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 border border-slate-200/80 px-2.5 py-1 text-xs text-slate-600 max-w-full">
              <span className="font-semibold shrink-0">Previously missed:</span>
              <span className="line-through text-rose-600 font-medium break-words">
                {mistake.userAnswer}
              </span>
            </div>
          )}
        </div>

        {showAudioSpeaker && mistake.audioText && (
          <div className="shrink-0">
            <AudioSpeaker text={mistake.audioText} size="sm" as="button" />
          </div>
        )}
      </div>

      {/* Optional Reading Context Card */}
      {mistake.readingContext && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-3 flex items-start gap-2.5">
          <BookOpen className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
            {mistake.readingContext}
          </p>
        </div>
      )}

      {/* Optional Fill-in-the-Blank Sentence Card */}
      {mistake.sentenceWithBlank && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 space-y-1.5">
          <p className="text-sm sm:text-base font-semibold text-slate-900">
            {mistake.sentenceWithBlank}
          </p>
          {mistake.sentenceTranslationEn && (
            <p className="pt-1.5 border-t border-slate-200/70 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 mr-1.5 align-middle">
                EN
              </span>
              {mistake.sentenceTranslationEn}
            </p>
          )}
        </div>
      )}

      {/* MODE A: MULTIPLE-CHOICE RETRY */}
      {isMultipleChoice && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {shuffledOptions.map((opt) => {
              const isSelected = selectedOption === opt;
              const isSolvedChoice = status === 'correct' && opt === mistake.correctAnswer;
              const isWrongChoice = status === 'wrong' && isSelected;

              let optionStyle =
                'bg-white border-slate-200/90 text-slate-800 hover:border-[#059669]/50 hover:bg-emerald-50/40';
              if (isSolvedChoice) {
                optionStyle = 'bg-emerald-50 border-[#059669] text-emerald-950';
              } else if (isWrongChoice) {
                optionStyle = 'bg-rose-50 border-rose-400 text-rose-950';
              } else if (isSelected) {
                optionStyle = 'bg-emerald-50/70 border-[#059669] text-slate-900';
              }

              return (
                <button
                  key={`${mistake.id}-${opt}`}
                  type="button"
                  disabled={status === 'correct' || isRevealed}
                  onClick={() => {
                    setSelectedOption(opt);
                    if (status === 'wrong') setStatus('idle');
                  }}
                  className={`min-h-[44px] w-full text-left px-4 py-3 rounded-xl border text-sm font-semibold transition-colors duration-150 cursor-pointer disabled:cursor-default ${optionStyle}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {status !== 'correct' && !isRevealed && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!selectedOption}
                onClick={handleCheckMultipleChoice}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed"
              >
                Check Answer
              </button>

              {status === 'wrong' && (
                <>
                  <button
                    type="button"
                    onClick={handleResetAttempt}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 text-slate-700 font-semibold text-xs transition-colors duration-150 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Try Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRevealed(true)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 text-slate-600 font-semibold text-xs transition-colors duration-150 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Reveal Answer</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE B: ACTIVE TYPING RETRY */}
      {!isMultipleChoice && (
        <div className="space-y-3">
          {useTextarea ? (
            <textarea
              rows={3}
              value={typedAnswer}
              disabled={status === 'correct' || isRevealed}
              onChange={(e) => {
                setTypedAnswer(e.target.value);
                if (status === 'wrong' || status === 'diacritic_mismatch') {
                  setStatus('idle');
                }
              }}
              placeholder="Type your Lithuanian answer here..."
              className="w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#059669] disabled:bg-slate-50 disabled:text-slate-500 transition-colors"
            />
          ) : (
            <input
              type="text"
              value={typedAnswer}
              disabled={status === 'correct' || isRevealed}
              onChange={(e) => {
                setTypedAnswer(e.target.value);
                if (status === 'wrong' || status === 'diacritic_mismatch') {
                  setStatus('idle');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCheckTyped();
                }
              }}
              placeholder="Type your Lithuanian answer here..."
              className="w-full min-h-[44px] rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#059669] disabled:bg-slate-50 disabled:text-slate-500 transition-colors"
            />
          )}

          {status !== 'correct' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-medium text-slate-600">
                  Tap to insert Lithuanian letters (↑ for capitals):
                </span>
                {mistake.strictDiacritics && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80">
                    Diacritics Required
                  </span>
                )}
              </div>
              <DiacriticQuickBar
                onInsert={handleInsertDiacritic}
                disabled={isRevealed}
              />
            </div>
          )}

          {showHint && status !== 'correct' && !isRevealed && (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3.5 py-2 text-xs text-amber-950 font-medium">
              <span className="font-bold">Hint: </span>
              <span className="font-mono tracking-wide">{firstLetterHint}</span>
            </div>
          )}

          {status !== 'correct' && !isRevealed && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!typedAnswer.trim()}
                onClick={handleCheckTyped}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed"
              >
                Check Answer
              </button>

              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 text-slate-700 font-semibold text-xs transition-colors duration-150 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                <span>{showHint ? 'Hide Hint' : 'Hint'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsRevealed(true)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 text-slate-600 font-semibold text-xs transition-colors duration-150 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Reveal Answer</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Wrong / Diacritic-Mismatch Feedback Banner */}
      {status === 'wrong' && !isRevealed && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-900">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>Not quite — try again!</span>
        </div>
      )}

      {status === 'diacritic_mismatch' && !isRevealed && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Almost! Check Lithuanian diacritics (ą, č, ę, ė, į, š, ų, ū, ž).
          </span>
        </div>
      )}

      {/* Study Reveal Box (Submission disabled until Hide & Retry) */}
      {isRevealed && status !== 'correct' && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Correct Answer (Study Mode)
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900">
            {mistake.correctAnswer}
          </p>
          {mistake.explanation && (
            <p className="text-xs text-slate-600 leading-relaxed">
              {mistake.explanation}
            </p>
          )}
          <div className="pt-1">
            <button
              type="button"
              onClick={handleHideAndRetry}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition-colors duration-150 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Hide &amp; Retry</span>
            </button>
          </div>
        </div>
      )}

      {/* Solved Banner + Clear Mistake (+5 XP) CTA */}
      {status === 'correct' && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200/90 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>Teisingai! • Correct!</span>
          </div>

          {mistake.explanation && (
            <p className="text-xs text-emerald-950/85 leading-relaxed">
              {mistake.explanation}
            </p>
          )}

          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => onResolve(mistake.id)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white font-semibold text-sm tabular-nums transition-colors duration-150 cursor-pointer"
            >
              Clear Mistake (+5 XP)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
