'use client';

import React, { useState, useRef } from 'react';
import {
  FileText,
  Headphones,
  Volume2,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  RotateCcw,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { DiacriticQuickBar } from '@/components/DiacriticQuickBar';
import { sounds } from '@/lib/audio';

// =========================================================================
// NŠA WRITING MOCK PROMPTS (50–80 WORDS)
// =========================================================================
interface WritingPromptItem {
  id: string;
  cefr: 'A1' | 'A2';
  title: string;
  instructions: string;
  bulletPoints: string[];
  minWords: number;
  maxWords: number;
}

const NSA_WRITING_PROMPTS: WritingPromptItem[] = [
  {
    id: 'w-a1-friend-email',
    cefr: 'A1',
    title: 'Laiškas draugui apie savaitgalį (Informal Message)',
    instructions:
      'Parašykite trumpą žinutę draugui apie savo savaitgalio planus (50–65 žodžiai).',
    bulletPoints: [
      'Pasisveikinkite ir paklauskite, kaip jam/jai sekasi.',
      'Parašykite, ką planuojate veikti šeštadienį.',
      'Pakvieskite susitikti sekmadienį kavinėje arba parke.',
    ],
    minWords: 50,
    maxWords: 65,
  },
  {
    id: 'w-a2-landlord-email',
    cefr: 'A2',
    title: 'El. laiškas dėl buto nuomos (Apartment Inquiry)',
    instructions:
      'Matėte skelbimą apie nuomojamą butą Vilniuje. Parašykite savininkui el. laišką (60–80 žodžių).',
    bulletPoints: [
      'Mandagiai pasisveikinkite ir prisistatykite (kas esate, kur dirbate/mokotės).',
      'Paklauskite apie mėnesinę kainą ir komunalinius mokesčius.',
      'Pasiteiraukite, kada galėtumėte apžiūrėti butą.',
      'Mandagiai atsisveikinkite.',
    ],
    minWords: 60,
    maxWords: 80,
  },
  {
    id: 'w-a2-trip-letter',
    cefr: 'A2',
    title: 'Laiškas draugui apie kelionę (Past Trip & Recommendation)',
    instructions:
      'Praeitą savaitgalį lankėtės kitame Lietuvos mieste. Parašykite draugui laišką (60–80 žodžių).',
    bulletPoints: [
      'Parašykite, kur buvote ir kokiu transportu važiavote.',
      'Papasakokite, ką matėte ir ką veikėte.',
      'Palyginkite tą miestą su savo miestu (naudokite jungtukus nes / todėl / bet).',
      'Pasiūlykite kitą kartą nuvažiuoti kartu.',
    ],
    minWords: 60,
    maxWords: 80,
  },
];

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

export const NsaWritingMock: React.FC<{ onXpEarned?: (xp: number) => void }> = ({
  onXpEarned,
}) => {
  const [selectedPromptId, setSelectedPromptId] = useState(NSA_WRITING_PROMPTS[0].id);
  const [text, setText] = useState('');
  const [isGrading, setIsGrading] = useState(false);
  const [gradeResult, setGradeResult] = useState<WritingGradeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activePrompt =
    NSA_WRITING_PROMPTS.find((p) => p.id === selectedPromptId) || NSA_WRITING_PROMPTS[0];

  const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const inWordRange =
    wordCount >= activePrompt.minWords && wordCount <= activePrompt.maxWords;

  const handleInsertDiacritic = (char: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => prev + char);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + char + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + char.length, start + char.length);
    });
  };

  const handleGrade = async () => {
    if (!text.trim() || isGrading) return;
    setIsGrading(true);
    setErrorMsg(null);
    setGradeResult(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25_000);
    let graded: WritingGradeResult | null = null;

    try {
      const res = await fetch('/api/tutor/grade-writing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cefr: activePrompt.cefr,
          promptTitle: activePrompt.title,
          promptInstructions: activePrompt.instructions,
          bulletPoints: activePrompt.bulletPoints,
          minWords: activePrompt.minWords,
          maxWords: activePrompt.maxWords,
          submission: text,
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
        setErrorMsg(
          data?.error || `Grading failed (HTTP ${res.status}). Please try again.`
        );
        return;
      }

      if (typeof data.overallScore !== 'number') {
        setErrorMsg('Received an invalid grading response. Please try again.');
        return;
      }

      graded = data as WritingGradeResult;
      setGradeResult(graded);
    } catch (err) {
      console.error('[GRADE_WRITING_CLIENT_ERROR]:', err);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setErrorMsg(
        isTimeout
          ? 'Grading timed out. Please try again.'
          : 'Network error while grading. Please try again.'
      );
      return;
    } finally {
      clearTimeout(timeoutId);
      setIsGrading(false);
    }

    if (graded) {
      try {
        if (graded.passed) {
          sounds.playSuccess();
          onXpEarned?.(30);
        } else {
          onXpEarned?.(10);
        }
      } catch (sideEffectErr) {
        console.warn('[GRADE_WRITING_SIDE_EFFECT_NOTICE]:', sideEffectErr);
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Prompt Selector */}
      <div className="flex flex-wrap gap-2">
        {NSA_WRITING_PROMPTS.map((p) => {
          const selected = p.id === activePrompt.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedPromptId(p.id);
                setGradeResult(null);
                setErrorMsg(null);
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                selected
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400'
              }`}
            >
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  selected ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {p.cefr}
              </span>
              <span className="truncate max-w-[200px] sm:max-w-none">{p.title.split('(')[0].trim()}</span>
            </button>
          );
        })}
      </div>

      {/* Prompt Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {activePrompt.title}
              </h3>
              <p className="text-xs text-slate-500">{activePrompt.instructions}</p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-700 shrink-0 tabular-nums">
            {activePrompt.minWords}–{activePrompt.maxWords} words
          </span>
        </div>

        <ul className="space-y-1.5 bg-slate-50 border border-slate-200/70 rounded-xl p-3.5">
          {activePrompt.bulletPoints.map((bp, idx) => (
            <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <span>{bp}</span>
            </li>
          ))}
        </ul>

        {/* Textarea + Live Word Counter + Diacritic Quick-Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-600">Your Lithuanian response</span>
            <span
              className={`font-bold tabular-nums px-2 py-0.5 rounded-md ${
                inWordRange
                  ? 'bg-emerald-50 text-emerald-700'
                  : wordCount > activePrompt.maxWords
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {wordCount} / {activePrompt.minWords}–{activePrompt.maxWords} words
            </span>
          </div>

          <textarea
            ref={textareaRef}
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Labas! Rašykite čia bendrine lietuvių kalba..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
          />

          <DiacriticQuickBar onInsert={handleInsertDiacritic} disabled={isGrading} />
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setText('');
              setGradeResult(null);
              setErrorMsg(null);
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={handleGrade}
            disabled={isGrading || wordCount < 5}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            {isGrading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Grading with NŠA Rubric...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Grade My Writing</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* RAG-Grounded Writing Scorecard */}
      {gradeResult && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  gradeResult.passed
                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                    : 'bg-amber-50 text-amber-600 border border-amber-200'
                }`}
              >
                {gradeResult.passed ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {gradeResult.passed ? 'NŠA Writing Passed' : 'Needs Improvement'}
                </h4>
                <p className="text-xs text-slate-500">{gradeResult.examinerNote}</p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {gradeResult.overallScore}
                <span className="text-xs font-semibold text-slate-400">/100</span>
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                  gradeResult.passed
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {gradeResult.passed ? 'Pass (>= 60)' : 'Below 60'}
              </span>
            </div>
          </div>

          {/* 4-Pillar Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'Task', value: gradeResult.breakdown.taskCompletion, max: 30 },
              { label: 'Structure', value: gradeResult.breakdown.structure, max: 20 },
              { label: 'Grammar', value: gradeResult.breakdown.grammarAndCases, max: 30 },
              { label: 'Diacritics', value: gradeResult.breakdown.orthographyAndDiacritics, max: 20 },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 text-center"
              >
                <div className="text-[11px] font-semibold text-slate-500">{item.label}</div>
                <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {item.value}/{item.max}
                </div>
              </div>
            ))}
          </div>

          {/* Highlighted Diacritic & Case Errors */}
          {gradeResult.errors && gradeResult.errors.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Highlighted Corrections
              </h5>
              <div className="space-y-1.5">
                {gradeResult.errors.map((err, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-amber-50/60 border border-amber-200/80 p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span className="line-through text-slate-500">{err.original}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded">
                        {err.correction}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                        {err.type}
                      </span>
                    </div>
                    <p className="text-slate-600">{err.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Corrected Bendrinė lietuvių kalba version */}
          <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3.5 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Corrected Bendrinė lietuvių kalba Version
            </div>
            <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-line">
              {gradeResult.correctedLithuanian}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// NŠA LISTENING DRILL (STRICT 2-PLAY LIMIT PER ATTEMPT)
// =========================================================================
interface ListeningQuestion {
  id: string;
  cefr: 'A1' | 'A2';
  audioTextLt: string;
  transcriptEn: string;
  explanationEn: string;
  questionLt: string;
  questionEn: string;
  options: string[];
  correctAnswer: string;
  grammarTopic: string;
}

const NSA_LISTENING_QUESTIONS: ListeningQuestion[] = [
  {
    id: 'l-01',
    cefr: 'A1',
    audioTextLt:
      'Laba diena! Traukinys iš Vilniaus į Kauną išvyksta keturioliktą valandą penkiolika minučių iš trečiojo kelio.',
    transcriptEn:
      'Good afternoon! The train from Vilnius to Kaunas departs at 14:15 from track 3.',
    explanationEn:
      'Listen for „iš trečiojo kelio“ ("from the third track / track 3"). „Keturioliktą valandą penkiolika minučių“ is the departure time (14:15), not the platform.',
    questionLt: 'Iš kurio kelio išvyksta traukinys į Kauną?',
    questionEn: 'From which track does the train to Kaunas depart?',
    options: ['Iš 1 kelio', 'Iš 2 kelio', 'Iš 3 kelio', 'Iš 4 kelio'],
    correctAnswer: 'Iš 3 kelio',
    grammarTopic: 'Skaičiai ir tvarkaraštis (klausymas)',
  },
  {
    id: 'l-02',
    cefr: 'A1',
    audioTextLt:
      'Sveiki! Norėčiau puodelio juodos kavos be cukraus ir vieno obuolių pyrago gabalėlio. Ar galima mokėti kortele?',
    transcriptEn:
      'Hello! I would like a cup of black coffee without sugar and one slice of apple pie. Can I pay by card?',
    explanationEn:
      'The customer orders „puodelio juodos kavos be cukraus“ (black coffee without sugar) and „vieno obuolių pyrago gabalėlio“ (one slice of apple pie). Both „kavos“ and „pyrago“ use the partitive Genitive (Kilmininkas).',
    questionLt: 'Ko užsisako klientas kavinėje?',
    questionEn: 'What does the customer order at the café?',
    options: [
      'Juodos kavos be cukraus ir obuolių pyrago',
      'Žalios arbatos su pienu',
      'Kavos su pienu ir sumuštinio',
      'Tik stiklinės vandens',
    ],
    correctAnswer: 'Juodos kavos be cukraus ir obuolių pyrago',
    grammarTopic: 'Dalinis Kilmininkas (kavos, pyrago)',
  },
  {
    id: 'l-03',
    cefr: 'A2',
    audioTextLt:
      'Laba diena, čia šeimos klinika. Primename, kad jūsų vizitas pas gydytoją vyks ketvirtadienį dešimtą valandą ryto. Prašome atsinešti asmens tapatybės kortelę.',
    transcriptEn:
      'Good afternoon, this is the family clinic. We remind you that your doctor’s appointment will take place on Thursday at 10:00 in the morning. Please bring your identity card.',
    explanationEn:
      'The clinic confirms „ketvirtadienį dešimtą valandą ryto“ ("on Thursday at 10:00 in the morning").',
    questionLt: 'Kada vyks vizitas pas gydytoją?',
    questionEn: 'When is the doctor’s appointment?',
    options: [
      'Ketvirtadienį 10:00 ryto',
      'Trečiadienį 14:00',
      'Penktadienį 09:00',
      'Vizitas atšauktas',
    ],
    correctAnswer: 'Ketvirtadienį 10:00 ryto',
    grammarTopic: 'Savaitės dienos ir oficialūs pranešimai',
  },
  {
    id: 'l-04',
    cefr: 'A2',
    audioTextLt:
      'Praeitą savaitgalį planavome važiuoti prie jūros į Palangą, bet labai lijo, todėl likome Vilniuje ir aplankėme Nacionalinį muziejų.',
    transcriptEn:
      'Last weekend we planned to drive to the seaside in Palanga, but it rained heavily, so we stayed in Vilnius and visited the National Museum.',
    explanationEn:
      'The reason is „bet labai lijo, todėl likome Vilniuje“ ("but it rained heavily, so we stayed in Vilnius"). „Todėl“ means "therefore / so".',
    questionLt: 'Kodėl jie liko Vilniuje?',
    questionEn: 'Why did they stay in Vilnius?',
    options: [
      'Nes labai lijo',
      'Nes traukinys vėlavo',
      'Nes muziejus buvo uždarytas',
      'Nes jie sirgo',
    ],
    correctAnswer: 'Nes labai lijo',
    grammarTopic: 'Būtasis kartinis laikas ir jungtukas „todėl“',
  },
];

const MAX_PLAYS_PER_ATTEMPT = 2;

export const NsaListeningDrill: React.FC<{ onXpEarned?: (xp: number) => void }> = ({
  onXpEarned,
}) => {
  const [idx, setIdx] = useState(0);
  const [playsUsed, setPlaysUsed] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selected, setSelected] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [ragTip, setRagTip] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  const q = NSA_LISTENING_QUESTIONS[idx];
  const canPlay = playsUsed < MAX_PLAYS_PER_ATTEMPT && !isPlaying;

  const handlePlayAudio = async () => {
    if (!canPlay) return;
    setIsPlaying(true);
    setAudioError(null);

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch(
        `/api/tts?text=${encodeURIComponent(q.audioTextLt.trim())}&v=5`,
        {
          method: 'GET',
          signal: controller.signal,
        }
      );

      if (!res.ok) {
        throw new Error(`TTS request failed with HTTP ${res.status}`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setIsPlaying(false);
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setIsPlaying(false);
          reject(new Error('Audio playback failed'));
        };
        audio
          .play()
          .then(() => {
            setPlaysUsed((prev) => prev + 1);
          })
          .catch((playErr) => {
            URL.revokeObjectURL(url);
            setIsPlaying(false);
            reject(playErr);
          });
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      if (ttsAbortRef.current === controller) {
        setAudioError(
          isTimeout
            ? 'Audio timed out. Tap Play to try again.'
            : 'Could not load audio. Tap Play to try again.'
        );
      }
    } finally {
      clearTimeout(timeoutId);
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
      setIsPlaying(false);
    }
  };

  const handleSubmit = async () => {
    if (!selected || submitted) return;
    setSubmitted(true);
    const correct = selected === q.correctAnswer;
    if (correct) {
      setScore((prev) => prev + 1);
      sounds.playSuccess();
    } else {
      sounds.playError();
      try {
        const res = await fetch('/api/tutor/explain-mistake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cefr: q.cefr,
            grammarTopic: q.grammarTopic,
            prompt: q.questionLt,
            sentence: q.audioTextLt,
            userAnswer: selected,
            correctAnswer: q.correctAnswer,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.explanation) setRagTip(data.explanation);
        }
      } catch {
        // Silent fallback
      }
    }
  };

  const handleNext = () => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setAudioError(null);
    if (idx + 1 < NSA_LISTENING_QUESTIONS.length) {
      setIdx((prev) => prev + 1);
      setPlaysUsed(0);
      setSelected('');
      setSubmitted(false);
      setRagTip(null);
      setIsPlaying(false);
    } else {
      setFinished(true);
      onXpEarned?.(score * 10 + 10);
    }
  };

  const handleRestart = () => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setAudioError(null);
    setIdx(0);
    setPlaysUsed(0);
    setSelected('');
    setSubmitted(false);
    setScore(0);
    setFinished(false);
    setRagTip(null);
    setIsPlaying(false);
  };

  if (finished) {
    const pct = Math.round((score / NSA_LISTENING_QUESTIONS.length) * 100);
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
          <Headphones className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">NŠA Listening Complete</h3>
        <p className="text-sm text-slate-500">
          Score: <strong className="text-slate-900 tabular-nums">{score}/{NSA_LISTENING_QUESTIONS.length} ({pct}%)</strong>
        </p>
        <button
          type="button"
          onClick={handleRestart}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>New Attempt</span>
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold">
            {q.cefr}
          </span>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            Recording {idx + 1} of {NSA_LISTENING_QUESTIONS.length}
          </span>
        </div>

        {/* Official NŠA 2-Play Limit Counter */}
        <span
          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border tabular-nums ${
            playsUsed >= MAX_PLAYS_PER_ATTEMPT
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {playsUsed >= MAX_PLAYS_PER_ATTEMPT ? (
            <>
              <Lock className="w-3 h-3" />
              <span>Attempt 2 of 2 (Limit reached)</span>
            </>
          ) : (
            <span>
              Attempt {Math.min(playsUsed + (isPlaying ? 0 : 1), MAX_PLAYS_PER_ATTEMPT)} of{' '}
              {MAX_PLAYS_PER_ATTEMPT}
            </span>
          )}
        </span>
      </div>

      {audioError && (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {audioError}
        </p>
      )}

      {/* Audio Player Bar */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">NŠA Audio Recording</div>
            <div className="text-xs text-slate-500">
              Official exam rule: max 2 plays per attempt ({MAX_PLAYS_PER_ATTEMPT - playsUsed}{' '}
              remaining)
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePlayAudio}
          disabled={!canPlay}
          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
        >
          {isPlaying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Playing ({playsUsed}/{MAX_PLAYS_PER_ATTEMPT})...</span>
            </>
          ) : playsUsed >= MAX_PLAYS_PER_ATTEMPT ? (
            <>
              <Lock className="w-3.5 h-3.5" />
              <span>2/2 Plays Used</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4" />
              <span>{playsUsed === 0 ? 'Play Recording (1/2)' : 'Replay (2/2)'}</span>
            </>
          )}
        </button>
      </div>

      {/* Question */}
      <div>
        <h3 className="text-base font-bold text-slate-900">{q.questionLt}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{q.questionEn}</p>
      </div>

      {/* Options */}
      <div className="space-y-2">
        {q.options.map((opt) => {
          const isSelected = selected === opt;
          const isRight = submitted && opt === q.correctAnswer;
          const isWrong = submitted && isSelected && opt !== q.correctAnswer;

          return (
            <button
              key={opt}
              type="button"
              disabled={submitted}
              onClick={() => setSelected(opt)}
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition cursor-pointer flex items-center justify-between gap-2 ${
                isRight
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold'
                  : isWrong
                  ? 'bg-amber-50 border-amber-400 text-amber-950'
                  : isSelected
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 hover:border-emerald-400 text-slate-800'
              }`}
            >
              <span>{opt}</span>
              {isRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
              {isWrong && <XCircle className="w-4 h-4 text-amber-600 shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Transcript + Explanation + RAG feedback after submission */}
      {submitted && (
        <div
          className={`rounded-2xl border p-4 space-y-3 text-xs ${
            selected === q.correctAnswer
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-rose-50/70 border-rose-200 text-rose-950'
          }`}
        >
          {/* 1. Explicit Right / Wrong Status Header */}
          <div className="flex items-start gap-2 font-bold text-sm">
            {selected === q.correctAnswer ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Teisingai! • Correct!</span>
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>Not quite — Correct answer: {q.correctAnswer}</span>
              </>
            )}
          </div>

          {/* 2. Clear English Explanation */}
          <p
            className={`leading-relaxed ${
              selected === q.correctAnswer ? 'text-emerald-900' : 'text-rose-900'
            }`}
          >
            {q.explanationEn}
          </p>

          {/* 3. Bilingual Transcript (LT + EN) */}
          <div
            className={`pt-2.5 border-t space-y-1.5 ${
              selected === q.correctAnswer ? 'border-emerald-200/80' : 'border-rose-200/80'
            }`}
          >
            <div className="font-bold uppercase tracking-wider text-[10px] text-slate-600">
              Transcript
            </div>
            <p className="text-slate-900 leading-relaxed">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-800 mr-1.5 align-middle">
                LT
              </span>
              <span className="align-middle">{q.audioTextLt}</span>
            </p>
            <p className="text-slate-700 leading-relaxed">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 mr-1.5 align-middle">
                EN
              </span>
              <span className="align-middle">{q.transcriptEn}</span>
            </p>
          </div>

          {/* 4. Optional RAG Grammar Tip */}
          {ragTip && (
            <p
              className={`pt-2 border-t leading-relaxed ${
                selected === q.correctAnswer
                  ? 'border-emerald-200/80 text-emerald-900'
                  : 'border-rose-200/80 text-rose-950'
              }`}
            >
              {ragTip}
            </p>
          )}
        </div>
      )}

      {/* Action */}
      <div className="flex justify-end">
        {!submitted ? (
          <button
            type="button"
            disabled={!selected}
            onClick={handleSubmit}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
          >
            Check Answer
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <span>
              {idx + 1 < NSA_LISTENING_QUESTIONS.length ? 'Next Recording' : 'Finish Drill'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
