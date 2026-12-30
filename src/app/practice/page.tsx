'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Dumbbell,
  Trophy,
  Play,
  Zap,
  Layers,
  Target,
  CheckCircle2,
  Clock,
  Flame,
  Mic,
  BookOpen,
  ChevronLeft,
  Coins,
  FileText,
  Headphones,
  GraduationCap,
} from 'lucide-react';
import { UNITS } from '@/data/curriculum';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { sounds } from '@/lib/audio';
import { haptics } from '@/lib/haptics';
import {
  getSavedPhrases,
  syncSavedPhrasesFromCloud,
  type SavedPhrase,
} from '@/lib/savedPhrases';
import { AudioSpeaker } from '@/components/AudioSpeaker';
import { MistakeRetryCard } from '@/components/MistakeRetryCard';
import { SpeakingLab } from '@/components/SpeakingLab';
import { NsaWritingMock, NsaListeningDrill } from '@/components/PracticeExamDrills';
import { useActiveTimer } from '@/hooks/useActiveTimer';
import { useIsNativeApp } from '@/hooks/useIsNativeApp';

type PracticeTab =
  | 'hub'
  | 'exam_prep'
  | 'vocab_drills'
  | 'speaking_lab'
  | 'mistakes_bank'
  | 'lessons';

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// High-frequency curated flashcard pairs across A1 Lithuanian
const VOCABULARY_DECK = [
  { lt: 'Labas rytas', en: 'Good morning', note: 'Greeting (masculine rytas)' },
  { lt: 'Laba diena', en: 'Good afternoon / Good day', note: 'Greeting (feminine diena)' },
  { lt: 'Labas vakaras', en: 'Good evening', note: 'Greeting (vakaras)' },
  { lt: 'Ačiū labai', en: 'Thank you very much', note: 'Polite expression' },
  { lt: 'Prašom', en: 'You are welcome / Please', note: 'Universal polite response' },
  { lt: 'Atsiprašau', en: 'Excuse me / Sorry', note: 'Apology or polite interruption' },
  { lt: 'Iki pasimatymo', en: 'See you later / Goodbye', note: 'Farewell' },
  { lt: 'Kaip sekasi?', en: 'How are you? / How is it going?', note: 'Informal greeting question' },
  { lt: 'Aš esu iš Lietuvos', en: 'I am from Lithuania', note: 'Verb būti + iš + Genitive' },
  { lt: 'Kiek tai kainuoja?', en: 'How much does it cost?', note: 'Asking price' },
  { lt: 'Norėčiau kavos su pienu', en: 'I would like coffee with milk', note: 'Café order with Genitive & Instrumental' },
  { lt: 'Ar galima mokėti kortele?', en: 'Can I pay by card?', note: 'Instrumental: kortele' },
  { lt: 'Kur yra stotelė?', en: 'Where is the bus stop?', note: 'Direction question' },
  { lt: 'Eikite tiesiai ir į dešinę', en: 'Walk straight ahead and to the right', note: 'Directions command' },
  { lt: 'Čia yra jūsų raktas', en: 'Here is your key', note: 'Hotel amenity' },
  { lt: 'Katedros aikštė', en: 'Cathedral Square (Vilnius)', note: 'Famous landmark' },
];

export default function PracticePage() {
  const isNativeApp = useIsNativeApp();
  const { user } = useAuth();
  const {
    progress,
    resolveMistakeById,
    saveSpeedDrillScoreVal,
    recordVoiceDrill,
  } = useGame();

  const [activeTab, setActiveTab] = useState<PracticeTab>('hub');
  const [examSubTab, setExamSubTab] = useState<'writing' | 'listening'>('writing');
  const [vocabSubTab, setVocabSubTab] = useState<'flashcards' | 'speed_drill'>('flashcards');
  const [savedPhrases, setSavedPhrases] = useState<SavedPhrase[]>(() => getSavedPhrases());

  // Deep-link support (e.g. /practice?tab=vocab_drills from Aistė Tutor recap)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'vocab_drills') {
      queueMicrotask(() => {
        setActiveTab('vocab_drills');
        setVocabSubTab('flashcards');
      });
    }
  }, []);

  // Sync saved phrases from Firestore when signed in
  useEffect(() => {
    if (!user?.uid) return;
    let mounted = true;
    void syncSavedPhrasesFromCloud(user.uid).then((merged) => {
      if (mounted) setSavedPhrases(merged);
    });
    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const flashcardDeck = useMemo(() => {
    const seen = new Set<string>();
    const savedCards = savedPhrases
      .filter((p) => {
        const key = p.lt.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((p) => ({
        lt: p.lt,
        en: p.en || 'Saved phrase from Aistė',
        note: p.note || 'Saved from Aistė',
        isSaved: true,
      }));

    const baseCards = VOCABULARY_DECK.filter(
      (c) => !seen.has(c.lt.trim().toLowerCase())
    ).map((c) => ({ ...c, isSaved: false }));

    return [...savedCards, ...baseCards];
  }, [savedPhrases]);

  // Track active immersion time while practicing drills, speaking lab or flashcards
  useActiveTimer(activeTab !== 'hub');

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [knownCards, setKnownCards] = useState<number[]>([]);

  // Speed drill state
  const [drillActive, setDrillActive] = useState(false);
  const [drillTimeLeft, setDrillTimeLeft] = useState(60);
  const [drillScore, setDrillScore] = useState(0);
  const [drillCombo, setDrillCombo] = useState(0);
  const [drillQuestionIndex, setDrillQuestionIndex] = useState(0);
  const [drillAnsweredCount, setDrillAnsweredCount] = useState(0);
  const [drillFinished, setDrillFinished] = useState(false);
  const drillScoreSavedRef = useRef(false);

  // Speed drill pool generated from curriculum exercises with English subtitles
  const speedQuestions = useMemo(() => {
    return [
      {
        q: 'Kaip lietuviškai pasakyti „Thank you“?',
        englishSubtitle: 'How do you say "Thank you" in Lithuanian?',
        correct: 'Ačiū',
        options: [
          { lt: 'Ačiū', en: 'Thank you' },
          { lt: 'Prašau', en: 'Please / You are welcome' },
          { lt: 'Labas', en: 'Hello / Hi' },
          { lt: 'Taip', en: 'Yes' },
        ],
      },
      {
        q: 'Kaip lietuviškai pasisveikinti „Good afternoon / Good day“?',
        englishSubtitle: 'How do you say "Good afternoon / Good day" in Lithuanian?',
        correct: 'Laba diena',
        options: [
          { lt: 'Laba diena', en: 'Good afternoon / Good day' },
          { lt: 'Labanakt', en: 'Good night' },
          { lt: 'Viso gero', en: 'Goodbye' },
          { lt: 'Labas rytas', en: 'Good morning' },
        ],
      },
      {
        q: 'Kaip lietuviškai paklausti „How are you / How is it going?“?',
        englishSubtitle: 'How do you ask "How are you / How is it going?" in Lithuanian?',
        correct: 'Kaip sekasi?',
        options: [
          { lt: 'Kaip sekasi?', en: 'How are you / How is it going?' },
          { lt: 'Kur esi?', en: 'Where are you?' },
          { lt: 'Kas čia?', en: 'Who is here / What is this?' },
          { lt: 'Kiek valandų?', en: 'What time is it?' },
        ],
      },
      {
        q: 'Kaip užsisakyti „Coffee with milk“?',
        englishSubtitle: 'How do you order "Coffee with milk" in Lithuanian?',
        correct: 'Kava su pienu',
        options: [
          { lt: 'Kava su pienu', en: 'Coffee with milk' },
          { lt: 'Arbata su citrina', en: 'Tea with lemon' },
          { lt: 'Vanduo su ledu', en: 'Water with ice' },
          { lt: 'Sultys be cukraus', en: 'Juice without sugar' },
        ],
      },
      {
        q: 'Kaip lietuviškai paklausti „How much does this cost?“?',
        englishSubtitle: 'How do you ask "How much does this cost?" in Lithuanian?',
        correct: 'Kiek tai kainuoja?',
        options: [
          { lt: 'Kiek tai kainuoja?', en: 'How much does this cost?' },
          { lt: 'Kur tai yra?', en: 'Where is this place?' },
          { lt: 'Kada prasideda?', en: 'When does it start?' },
          { lt: 'Kas tai padarė?', en: 'Who made this?' },
        ],
      },
      {
        q: 'Kuri frazė nurodo kryptį „Walk straight ahead“?',
        englishSubtitle: 'Which direction phrase means "Walk straight ahead"?',
        correct: 'Eikite tiesiai',
        options: [
          { lt: 'Eikite tiesiai', en: 'Walk straight ahead' },
          { lt: 'Pasukite dešinėn', en: 'Turn right' },
          { lt: 'Pasukite kairėn', en: 'Turn left' },
          { lt: 'Sustokite čia', en: 'Stop here' },
        ],
      },
      {
        q: 'Kaip pasakyti „One euro (€1)“?',
        englishSubtitle: 'What is "One euro" in Lithuanian?',
        correct: 'Vienas euras',
        options: [
          { lt: 'Vienas euras', en: 'One euro (€1)' },
          { lt: 'Du eurai', en: 'Two euros (€2)' },
          { lt: 'Dešimt eurų', en: 'Ten euros (€10)' },
          { lt: 'Nulis eurų', en: 'Zero euros (€0)' },
        ],
      },
      {
        q: 'Kaip lietuviškai pasakyti „I am a student“?',
        englishSubtitle: 'How do you say "I am a student" in Lithuanian?',
        correct: 'Aš esu studentas',
        options: [
          { lt: 'Aš esu studentas', en: 'I am a student' },
          { lt: 'Tu esi studentas', en: 'You are a student' },
          { lt: 'Jis yra mokytojas', en: 'He is a teacher' },
          { lt: 'Mes mokomės', en: 'We are studying' },
        ],
      },
      {
        q: 'Kaip mandagiai atsiprašyti („Excuse me / Sorry“)?',
        englishSubtitle: 'How do you politely apologize or say "Excuse me / Sorry"?',
        correct: 'Atsiprašau',
        options: [
          { lt: 'Atsiprašau', en: 'Excuse me / Sorry' },
          { lt: 'Prašau', en: 'Please / You are welcome' },
          { lt: 'Sveiki', en: 'Greetings / Hello' },
          { lt: 'Viso gero', en: 'All the best / Goodbye' },
        ],
      },
      {
        q: 'Kuris lietuviškas žodis reiškia „Station“?',
        englishSubtitle: 'Which Lithuanian word means "Station (bus/train)"?',
        correct: 'Stotis',
        options: [
          { lt: 'Stotis', en: 'Station (train / bus)' },
          { lt: 'Biblioteka', en: 'Library' },
          { lt: 'Oro uostas', en: 'Airport' },
          { lt: 'Viešbutis', en: 'Hotel' },
        ],
      },
      {
        q: 'Kaip pasakyti kryptį „To the right“?',
        englishSubtitle: 'What is the Lithuanian direction for "To the right"?',
        correct: 'Į dešinę',
        options: [
          { lt: 'Į dešinę', en: 'To the right' },
          { lt: 'Į kairę', en: 'To the left' },
          { lt: 'Atgal', en: 'Backwards' },
          { lt: 'Tiesiai', en: 'Straight' },
        ],
      },
      {
        q: 'Kuris lietuviškas žodis reiškia „Bread“?',
        englishSubtitle: 'Which Lithuanian word means "Bread"?',
        correct: 'Duona',
        options: [
          { lt: 'Duona', en: 'Bread (rye/wheat)' },
          { lt: 'Sūris', en: 'Cheese' },
          { lt: 'Medus', en: 'Honey' },
          { lt: 'Pienas', en: 'Milk' },
        ],
      },
    ];
  }, []);

  const buildShuffledDrillDeck = () =>
    shuffleArray(speedQuestions).map((question) => ({
      ...question,
      options: shuffleArray(question.options),
    }));

  const [activeDrillQuestions, setActiveDrillQuestions] = useState(speedQuestions);

  // Speed drill timer effect (stable interval, pauses/stops if user leaves the drill)
  useEffect(() => {
    if (!drillActive) return;
    if (activeTab !== 'vocab_drills' || vocabSubTab !== 'speed_drill') {
      setDrillActive(false);
      return;
    }

    const timer = setInterval(() => {
      setDrillTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setDrillActive(false);
          setDrillFinished(true);
          sounds.playLevelComplete();
          return 0;
        }
        if (prev <= 4) {
          haptics.warningTick();
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [drillActive, activeTab, vocabSubTab]);

  // Persist score once when drill finishes
  useEffect(() => {
    if (drillFinished && drillScore > 0 && !drillScoreSavedRef.current) {
      drillScoreSavedRef.current = true;
      saveSpeedDrillScoreVal(drillScore);
    }
  }, [drillFinished, drillScore, saveSpeedDrillScoreVal]);

  const startSpeedDrill = () => {
    sounds.playClick();
    drillScoreSavedRef.current = false;
    setActiveDrillQuestions(buildShuffledDrillDeck());
    setDrillTimeLeft(60);
    setDrillScore(0);
    setDrillCombo(0);
    setDrillQuestionIndex(0);
    setDrillAnsweredCount(0);
    setDrillFinished(false);
    setDrillActive(true);
  };

  const handleDrillAnswer = (option: string) => {
    const currentQ = activeDrillQuestions[drillQuestionIndex] || activeDrillQuestions[0];
    if (option === currentQ.correct) {
      sounds.playSuccess();
      const comboMultiplier = drillCombo >= 4 ? 2 : drillCombo >= 2 ? 1.5 : 1;
      const points = Math.round(10 * comboMultiplier);
      setDrillScore((prev) => prev + points);
      setDrillCombo((prev) => prev + 1);
    } else {
      sounds.playError();
      setDrillCombo(0);
    }
    setDrillAnsweredCount((prev) => prev + 1);
    if (drillQuestionIndex + 1 >= activeDrillQuestions.length) {
      setActiveDrillQuestions(buildShuffledDrillDeck());
      setDrillQuestionIndex(0);
    } else {
      setDrillQuestionIndex((prev) => prev + 1);
    }
  };

  const safeCardIndex = flashcardDeck.length > 0 ? cardIndex % flashcardDeck.length : 0;
  const currentFlashcard = flashcardDeck[safeCardIndex] || VOCABULARY_DECK[0];

  const handleNextCard = () => {
    sounds.playClick();
    setIsFlipped(false);
    setCardIndex((prev) => (prev + 1) % flashcardDeck.length);
  };

  const handlePrevCard = () => {
    sounds.playClick();
    setIsFlipped(false);
    setCardIndex((prev) => (prev - 1 + flashcardDeck.length) % flashcardDeck.length);
  };

  const markKnown = () => {
    sounds.playSuccess();
    if (!knownCards.includes(safeCardIndex)) {
      setKnownCards([...knownCards, safeCardIndex]);
    }
    handleNextCard();
  };

  const mistakes = progress.mistakesBank || [];

  if (activeTab === 'speaking_lab') {
    return (
      <div className="fixed inset-0 z-40 bg-slate-50 flex flex-col overflow-hidden">
        <SpeakingLab onBack={() => setActiveTab('hub')} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Clean Mobile-Only 56px Sticky Header (matches Profile & Aistė) */}
      <header className="sticky top-0 z-30 flex md:hidden items-center justify-between h-14 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        {activeTab !== 'hub' ? (
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setActiveTab('hub');
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1.5 px-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4 text-slate-500" />
            <span>Practice</span>
          </button>
        ) : (
          <h1 className="text-lg font-bold tracking-tight text-slate-900">Practice</h1>
        )}

        <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[#059669] text-[11px] font-semibold shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>No Penalty</span>
        </span>
      </header>

      <div className="mx-auto max-w-4xl px-4 sm:px-8 pt-5 sm:pt-8">
        {/* Back to Hub Button on Desktop when in sub-tab */}
        {activeTab !== 'hub' && (
          <div className="hidden md:block mb-5">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('hub');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors duration-150 py-2 px-3 rounded-xl bg-white border border-slate-200/80 hover:border-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back to Practice</span>
            </button>
          </div>
        )}

        {/* Practice Header (Desktop & Subtitle) */}
        <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="hidden md:flex items-center gap-2 mb-1.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 border border-emerald-200/70 text-[#059669]">
                <Dumbbell className="h-3.5 w-3.5" />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#059669]">
                Practice Gym
              </span>
            </div>
            <h1 className="hidden md:block text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Mastery &amp; Practice Drills
            </h1>
            <p className="text-sm text-slate-500 leading-relaxed md:mt-1">
              Exam prep, vocabulary drills, pronunciation, and mistake review with zero heart penalty.
            </p>
          </div>

          {/* Desktop Penalty-Free Mode Badge */}
          <div className="hidden md:inline-flex items-center gap-2 bg-emerald-50/80 px-3.5 py-2 rounded-full border border-emerald-200/80 text-[#059669] text-xs font-semibold shrink-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Penalty-Free Mode</span>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* PRACTICE GYM HUB: STRUCTURED 2x3 GRID                                */}
        {/* ==================================================================== */}
        {activeTab === 'hub' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Card 1: NŠA Exam Prep (Writing & Listening) */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('exam_prep');
              }}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-emerald-400 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 group-hover:scale-105 transition-transform">
                    <GraduationCap className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                    Writing &amp; Listening
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-emerald-600 transition-colors">
                  NŠA Exam Prep
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Practice A1–A2 exam writing mocks with rubric grading and strict 2-play listening drills.
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-600">
                <span>Open Exam Prep</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>

            {/* Card 2: Vocabulary Drills (Flashcards & 60s Speed Drill) */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('vocab_drills');
              }}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-indigo-300 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 group-hover:scale-105 transition-transform">
                    <Layers className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2.5 py-0.5 rounded-full tabular-nums">
                    {knownCards.length}/{VOCABULARY_DECK.length} Mastered
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-indigo-600 transition-colors">
                  Vocabulary Drills
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Master essential A1 flashcards with native audio or race the 60-second speed blitz.
                  {progress.speedDrillHighScore ? ` High score: ${progress.speedDrillHighScore} pts.` : ''}
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-indigo-600">
                <span>Practice Vocab</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>

            {/* Card 3: Pronunciation Lab (Microphone Icon) */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('speaking_lab');
              }}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-rose-300 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 group-hover:scale-105 transition-transform">
                    <Mic className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-full">
                    Voice Studio
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-rose-600 transition-colors">
                  Pronunciation Lab
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Real-time speech recognition &amp; syllable stress trainer with instant pronunciation feedback.
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-rose-600">
                <span>Start Practice</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>

            {/* Card 4: Grammar Bank (Book Icon) */}
            <Link
              href="/grammar"
              onClick={() => sounds.playClick()}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-emerald-300 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 group-hover:scale-105 transition-transform">
                    <BookOpen className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                    7 Cases
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-emerald-600 transition-colors">
                  Grammar Bank
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Comprehensive interactive guide for noun cases, question markers, and declensions.
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-600">
                <span>Explore Grammar</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </Link>

            {/* Card 5: Mistake Review (Target Icon) */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('mistakes_bank');
              }}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-rose-300 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 group-hover:scale-105 transition-transform">
                    <Target className="w-6 h-6" />
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums ${
                      mistakes.length > 0
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {mistakes.length > 0 ? `${mistakes.length} to fix` : '0 Missed'}
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-rose-600 transition-colors">
                  Mistake Review
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Target and resolve exercises you answered incorrectly during lessons with zero penalty.
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-rose-600">
                <span>Clear Mistakes</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>

            {/* Card 6: Completed Lessons */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('lessons');
              }}
              className="btn-tactile bg-white border-2 border-slate-200/90 hover:border-sky-300 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between text-left transition-all group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center border border-sky-100 group-hover:scale-105 transition-transform">
                    <CheckCircle2 className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-bold text-sky-700 bg-sky-50 border border-sky-200/80 px-2.5 py-0.5 rounded-full tabular-nums">
                    {progress.completedLessons.length} Done
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-sky-600 transition-colors">
                  Completed Lessons
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  Revisit and replay any completed lesson on the learning path to reinforce mastery.
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-sky-600">
                <span>Replay Lessons</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>
          </div>
        )}

        {/* UNIFIED NŠA EXAM PREP (WRITING MOCK + LISTENING DRILL) */}
        {activeTab === 'exam_prep' && (
          <div className="w-full">
            <div
              role="tablist"
              aria-label="NŠA Exam Prep sections"
              className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-slate-100 border border-slate-200/80 mb-5 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={examSubTab === 'writing'}
                onClick={() => {
                  sounds.playClick();
                  setExamSubTab('writing');
                }}
                className={`min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                  examSubTab === 'writing'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 font-semibold'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Writing Mock</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={examSubTab === 'listening'}
                onClick={() => {
                  sounds.playClick();
                  setExamSubTab('listening');
                }}
                className={`min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                  examSubTab === 'listening'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 font-semibold'
                }`}
              >
                <Headphones className="w-4 h-4 shrink-0" />
                <span>Listening Drill</span>
              </button>
            </div>

            {examSubTab === 'writing' && (
              <NsaWritingMock
                onXpEarned={(xp) => recordVoiceDrill(xp, 'nsa_writing_mock')}
              />
            )}

            {examSubTab === 'listening' && (
              <NsaListeningDrill
                onXpEarned={(xp) => recordVoiceDrill(xp, 'nsa_listening_drill')}
              />
            )}
          </div>
        )}

        {/* UNIFIED VOCABULARY DRILLS (FLASHCARDS + 60s SPEED DRILL) */}
        {activeTab === 'vocab_drills' && (
          <div className="w-full">
            <div
              role="tablist"
              aria-label="Vocabulary Drills sections"
              className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-slate-100 border border-slate-200/80 mb-5 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={vocabSubTab === 'flashcards'}
                onClick={() => {
                  sounds.playClick();
                  setVocabSubTab('flashcards');
                }}
                className={`min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                  vocabSubTab === 'flashcards'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 font-semibold'
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span>Flashcards</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vocabSubTab === 'speed_drill'}
                onClick={() => {
                  sounds.playClick();
                  setVocabSubTab('speed_drill');
                }}
                className={`min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                  vocabSubTab === 'speed_drill'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 font-semibold'
                }`}
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>60s Speed Drill</span>
              </button>
            </div>

            {/* SUB-TAB 1: 60-SECOND SPEED DRILL */}
            {vocabSubTab === 'speed_drill' && (
              <div className="w-full">
            {!drillActive && !drillFinished && (
              <div className="rounded-3xl bg-gradient-to-br from-sky-500 to-indigo-600 p-8 sm:p-10 text-white shadow-xl text-center flex flex-col items-center">
                <div className="w-20 h-20 rounded-3xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-6 shadow-inner">
                  <Zap className="w-10 h-10 fill-white" />
                </div>
                <h2 className="text-3xl sm:text-4xl font-black tracking-tight mb-2">
                  60-Second Lithuanian Blitz
                </h2>
                <p className="text-white/90 text-sm sm:text-base max-w-lg mb-6 font-medium">
                  Answer as many Lithuanian phrases and vocabulary questions as possible in 60 seconds! Build multipliers and beat your personal record.
                </p>

                {progress.speedDrillHighScore ? (
                  <div className="mb-6 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/20 backdrop-blur-xs font-black text-xs uppercase tracking-wider">
                    <Trophy className="w-4 h-4 text-amber-300" />
                    <span>Personal Record: {progress.speedDrillHighScore} pts</span>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={startSpeedDrill}
                  className="btn-tactile px-8 py-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-900 font-black text-lg tracking-wide uppercase shadow-lg border-b-4 border-amber-600 active:border-b-0 cursor-pointer"
                >
                  Start 60s Drill
                </button>
              </div>
            )}

            {drillActive && (
              <div className="rounded-3xl bg-white border-2 border-slate-200 p-6 sm:p-8 shadow-md">
                {/* Timer & Score HUD */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-6">
                  <div className="flex items-center gap-2">
                    <Clock className={`w-6 h-6 ${drillTimeLeft <= 10 ? 'text-rose-500 animate-pulse' : 'text-sky-500'}`} />
                    <span className="text-2xl font-black font-mono text-slate-800">
                      {drillTimeLeft}s
                    </span>
                  </div>

                  {drillCombo >= 2 && (
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black animate-bounce">
                      <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
                      <span>{drillCombo}X COMBO!</span>
                    </div>
                  )}

                  <div className="text-right">
                    <span className="text-xs font-black text-slate-400 uppercase tracking-wider block">Score</span>
                    <span className="text-2xl font-black text-sky-600">{drillScore} pts</span>
                  </div>
                </div>

                {/* Question with English Subtitle */}
                <div className="text-center my-6 flex flex-col items-center">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Question #{drillAnsweredCount + 1}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
                    {(activeDrillQuestions[drillQuestionIndex] || activeDrillQuestions[0]).q}
                  </h3>
                  {(activeDrillQuestions[drillQuestionIndex] || activeDrillQuestions[0]).englishSubtitle && (
                    <div className="inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 shadow-2xs">
                      <span className="font-black uppercase tracking-wider text-[10px] text-emerald-700">
                        English Subtitle:
                      </span>
                      <span className="italic">
                        {(activeDrillQuestions[drillQuestionIndex] || activeDrillQuestions[0]).englishSubtitle}
                      </span>
                    </div>
                  )}
                </div>

                {/* 4 Fast Lithuanian Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto">
                  {(activeDrillQuestions[drillQuestionIndex] || activeDrillQuestions[0]).options.map((opt) => (
                    <button
                      key={`speed-opt-${drillQuestionIndex}-${opt.lt}`}
                      type="button"
                      onClick={() => handleDrillAnswer(opt.lt)}
                      className="btn-tactile p-4 rounded-2xl bg-slate-50 hover:bg-sky-50 border-2 border-slate-200 hover:border-sky-400 text-slate-800 font-black text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5"
                    >
                      <span className="text-base font-black text-slate-900">{opt.lt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {drillFinished && (
              <div className="rounded-3xl bg-white border-2 border-slate-200 p-8 text-center shadow-lg animate-pop">
                <div className="w-20 h-20 rounded-3xl bg-amber-100 text-amber-600 mx-auto flex items-center justify-center mb-4">
                  <Trophy className="w-10 h-10" />
                </div>
                <h3 className="text-3xl font-black text-slate-900 mb-1">Time&apos;s Up! Great work!</h3>
                <p className="text-slate-500 text-sm font-medium mb-6">
                  You completed the 60-second speed blitz.
                </p>

                <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto mb-4">
                  <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-100">
                    <span className="text-[11px] font-black text-sky-600 uppercase tracking-wider">Final Score</span>
                    <p className="text-2xl sm:text-3xl font-black text-sky-900">{drillScore}</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                    <span className="text-[11px] font-black text-amber-700 uppercase tracking-wider">XP Awarded</span>
                    <p className="text-2xl sm:text-3xl font-black text-amber-900">+{Math.round(drillScore / 2)}</p>
                  </div>
                </div>

                {/* $LABAS Token Reward Badge */}
                <div className="mb-6 max-w-sm mx-auto p-3 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-amber-100/80 flex items-center justify-center gap-2">
                  <Coins className="w-5 h-5 text-amber-600 shrink-0" />
                  <span className="text-xs font-black text-amber-950">
                    +{((Math.round(drillScore / 2)) / 100).toFixed(2)}{' '}
                    {isNativeApp ? 'Study Coins Earned!' : '$LABASCOIN Earned!'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={startSpeedDrill}
                  className="btn-tactile px-8 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white font-black text-sm uppercase tracking-wider border-b-4 border-sky-700 active:border-b-0 cursor-pointer"
                >
                  Play Again
                </button>
              </div>
            )}
          </div>
        )}

            {/* SUB-TAB 2: FLASHCARDS DECK */}
            {vocabSubTab === 'flashcards' && (
          <div className="w-full max-w-xl mx-auto flex flex-col items-center">
            {/* Card Progress */}
            <div className="w-full flex items-center justify-between text-xs font-black text-slate-500 mb-4 px-2 tabular-nums">
              <span>Card {safeCardIndex + 1} of {flashcardDeck.length}</span>
              <span className="text-emerald-600">
                Mastered: {knownCards.length}/{flashcardDeck.length}
              </span>
            </div>

            {/* 3D Flip Card */}
            <div
              onClick={() => { sounds.playClick(); setIsFlipped(!isFlipped); }}
              className="w-full h-80 rounded-3xl bg-white border-2 border-slate-200 shadow-md cursor-pointer select-none p-8 flex flex-col justify-between items-center text-center transition-all hover:border-sky-300 relative group"
            >
              <div className="w-full flex justify-between items-center gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                    {isFlipped ? 'English Translation' : 'Lithuanian Phrase'}
                  </span>
                  {'isSaved' in currentFlashcard && currentFlashcard.isSaved && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Saved from Aistė
                    </span>
                  )}
                </div>
                <AudioSpeaker text={currentFlashcard.lt} size="sm" as="button" />
              </div>

              {/* Main Content */}
              <div className="my-auto">
                <h3 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
                  {isFlipped ? currentFlashcard.en : currentFlashcard.lt}
                </h3>
                {isFlipped && (
                  <p className="text-xs font-bold text-slate-400 mt-2">
                    💡 {currentFlashcard.note}
                  </p>
                )}
              </div>

              <div className="text-xs font-bold text-slate-400 group-hover:text-sky-500 transition-colors">
                Tap card to flip
              </div>
            </div>

            {/* Card Controls */}
            <div className="flex items-center gap-4 mt-6">
              <button
                type="button"
                onClick={handlePrevCard}
                className="btn-tactile px-5 py-3 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-black text-sm active:scale-95 cursor-pointer"
              >
                Previous
              </button>

              <button
                type="button"
                onClick={markKnown}
                className="btn-tactile px-6 py-3 rounded-2xl bg-emerald-500 border-b-4 border-emerald-700 active:border-b-0 text-white font-black text-sm uppercase tracking-wider shadow-sm cursor-pointer"
              >
                Mastered
              </button>

              <button
                type="button"
                onClick={handleNextCard}
                className="btn-tactile px-5 py-3 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 font-black text-sm active:scale-95 cursor-pointer"
              >
                Next
              </button>
            </div>
            </div>
            )}
          </div>
        )}

        {/* TAB 3: MISTAKES BANK */}
        {activeTab === 'mistakes_bank' && (
          <div className="w-full">
            {mistakes.length === 0 ? (
              <div className="rounded-3xl bg-white border-2 border-slate-200 p-12 text-center shadow-xs">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center mb-4">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-black text-slate-900 mb-1">
                  Mistakes Bank Empty
                </h3>
                <p className="text-slate-500 text-sm font-medium max-w-sm mx-auto">
                  You have cleared all recorded mistakes. Keep practicing lessons and your missed items will be collected here for review!
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1 px-1">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                      Active Mistake Retry ({mistakes.length})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Answer each missed exercise correctly to clear it and earn +5 XP.
                    </p>
                  </div>
                  <span className="inline-flex items-center self-start sm:self-center text-xs font-semibold text-[#059669] bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-full tabular-nums shrink-0">
                    +5 XP per mistake solved
                  </span>
                </div>

                {mistakes.map((m) => (
                  <MistakeRetryCard
                    key={m.id}
                    mistake={m}
                    onResolve={resolveMistakeById}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: COMPLETED LESSONS REVIEW */}
        {activeTab === 'lessons' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {UNITS.flatMap((unit) => unit.lessons).map((lesson) => {
              const isCompleted = progress.completedLessons.includes(lesson.id);

              return (
                <div
                  key={lesson.id}
                  className={`rounded-2xl border-2 p-5 transition-all flex flex-col justify-between ${
                    isCompleted
                      ? 'border-emerald-200 bg-white hover:border-emerald-400 shadow-xs'
                      : 'border-slate-200 bg-slate-100/60 opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                        {lesson.unitId.toUpperCase()} • Lesson {lesson.order}
                      </span>
                      {isCompleted ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-400">Locked</span>
                      )}
                    </div>

                    <h3 className="text-lg font-black text-slate-800">
                      {lesson.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                      {lesson.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-400">
                      {lesson.exercises.length} Exercises
                    </span>
                    <Link
                      href={`/lesson/${lesson.id}`}
                      className="btn-tactile flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 border-b-4 border-sky-700 active:border-b-0 text-white font-black text-xs uppercase tracking-wider"
                    >
                      <Play className="h-3.5 w-3.5 fill-white" />
                      <span>Review</span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
