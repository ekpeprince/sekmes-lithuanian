'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Send,
  RotateCcw,
  Coffee,
  ShoppingBag,
  Compass,
  MessageCircle,
  Zap,
  Sliders,
  Settings,
  X,
  Brain,
  Trash2,
  User,
  Check,
  Lightbulb,
  Plus,
  History,
  Search,
  PhoneCall,
  MoreHorizontal,
  ChevronDown,
  GraduationCap,
  Award,
  Loader2,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
} from 'lucide-react';
import { sounds } from '@/lib/audio';
import { AisteLiveCallModal } from '@/components/AisteLiveCallModal';
import { NsaExamScorecard } from '@/components/NsaExamScorecard';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveTimer } from '@/hooks/useActiveTimer';
import { loadCurriculumProgress } from '@/lib/curriculumProgress';
import {
  saveNsaExamAttempt,
  type NsaExamScorePayload,
} from '@/lib/aiste-exam-simulator';
import {
  getTutorMemory,
  saveTutorMemory,
  recordNewSession,
  addLearnerFact,
  setLearnerName,
  formatTutorMemoryPrompt,
  clearTutorMemory,
  syncTutorMemoryFromCloud,
  syncTutorMemoryToCloud,
  TutorMemory,
} from '@/lib/tutorMemory';
import {
  getSessions,
  saveSession,
  deleteSession,
  createNewSession,
  getActiveSessionId,
  setActiveSessionId,
  getSession,
  syncTutorSessionsFromCloud,
  saveSessionToCloud,
  deleteSessionFromCloud,
  TutorMessage,
  TutorSession,
  INITIAL_AISTE_GREETING,
  INITIAL_AISTE_TRANSLATION,
  getTimestampNow,
} from '@/lib/tutorStorage';
import {
  getSavedPhrases,
  savePhrase,
  removeSavedPhrase,
  makePhraseId,
  syncSavedPhrasesFromCloud,
  type SavedPhrase,
} from '@/lib/savedPhrases';

import { FREE_CHAT_SCENARIO } from '@/data/scenarios';

type ScenarioType =
  | 'free-chat'
  | 'nsa-exam-a1'
  | 'nsa-exam-a2'
  | 'cafe'
  | 'market'
  | 'directions'
  | 'free'
  | 'custom';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  textLt: string;
  textEn?: string;
  tip?: string;
  timestamp: string;
  examScore?: NsaExamScorePayload;
}

interface Suggestion {
  lt: string;
  en: string;
}

let tutorMsgCounter = 0;
function createMessageId(prefix: string): string {
  tutorMsgCounter += 1;
  return `${prefix}-${tutorMsgCounter}`;
}

function getCurrentTimestamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionClass(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const PRESET_CUSTOM_TOPICS = [
  {
    topic: 'Buto nuoma Vilniuje (Apartment Rental)',
    role: 'Nuomotojas (Landlord)',
    icon: '🏠',
    description: 'Ask about monthly rent, utility bills (komunalka), pets, and arrange a viewing.',
  },
  {
    topic: 'Pas gydytoją (Doctor Visit)',
    role: 'Gydytojas (Doctor)',
    icon: '🏥',
    description: 'Explain symptoms (headache, fever, sore throat) and ask for advice or medicine.',
  },
  {
    topic: 'Darbo pokalbis (Job Interview)',
    role: 'Darbdavys / Vadovas (Interviewer / Manager)',
    icon: '💼',
    description: 'Introduce your career background, skills, and discuss working in Lithuania.',
  },
  {
    topic: 'Vilniaus oro uoste (Vilnius Airport)',
    role: 'Registracijos darbuotojas (Airport Agent)',
    icon: '✈️',
    description: 'Check in baggage, ask for boarding gate numbers, and show your passport.',
  },
  {
    topic: 'Viešbutyje (Hotel Check-in)',
    role: 'Viešbučio administratorius (Hotel Receptionist)',
    icon: '🏨',
    description: 'Check in with booking reservation, ask about breakfast times and Wi-Fi password.',
  },
  {
    topic: 'Trakų pilyje (Visiting Trakai Island Castle)',
    role: 'Ekskursijų gidas (Tour Guide)',
    icon: '🏰',
    description: 'Buy entrance tickets, ask about historical legends, and try traditional kibinai.',
  },
];

const SCENARIOS = [
  {
    id: 'free-chat' as ScenarioType,
    title: 'Free Conversation',
    name: 'Free Conversation',
    lithuanianName: 'Laisvas Pokalbis',
    subtitle: 'Laisvas Pokalbis • Open Talk',
    icon: Sparkles,
    color: 'from-amber-400 via-rose-400 to-indigo-500',
    greeting: 'Labas! Aš esu Aistė. Apie ką norėtum pasikalbėti šiandien?',
    greetingEn: "Hi! I'm Aistė. What would you like to talk about today?",
    tip: 'Feel free to speak about any topic! Aistė adapts to your level and gently corrects mistakes.',
    promptSystem: FREE_CHAT_SCENARIO.promptSystem,
    initialSuggestions: [
      { lt: 'Kaip sekasi?', en: 'How are you?' },
      { lt: 'Papasakok apie Lietuvą', en: 'Tell me about Lithuania' },
      { lt: 'Išmokyk mane naują žodį', en: 'Teach me a new word' },
    ],
  },
  {
    id: 'nsa-exam-a1' as ScenarioType,
    title: 'NŠA Exam • A1',
    name: 'NŠA Exam • A1',
    lithuanianName: 'Bazinė kategorija',
    subtitle: 'Bazinė kategorija • 10 min',
    icon: GraduationCap,
    color: 'from-emerald-600 to-teal-700',
    greeting:
      'Laba diena! Aš esu egzaminuotoja Aistė. Šiandien laikysime A1 bazinės kategorijos kalbėjimo egzaminą. Paspauskite „Live“, kad pradėtume pokalbį balsu.',
    greetingEn:
      'Good day! I am examiner Aistė. Tap Live to begin your 10-minute A1 oral exam simulation in standard Lithuanian.',
    tip: '3 parts: Prisistatymas (2–3 min), Pokalbis apie kasdienybę (4–5 min), Praktinė situacija (4–5 min).',
    initialSuggestions: [
      { lt: 'Laba diena! Aš pasiruošęs pradėti egzaminą.', en: 'Good day! I am ready to start the exam.' },
      { lt: 'Mano vardas... Aš gyvenu Vilniuje.', en: 'My name is... I live in Vilnius.' },
      { lt: 'Baigkime egzaminą ir įvertinkite mane.', en: 'Let us finish the exam and evaluate me.' },
    ],
  },
  {
    id: 'nsa-exam-a2' as ScenarioType,
    title: 'NŠA Exam • A2',
    name: 'NŠA Exam • A2',
    lithuanianName: 'I kategorija',
    subtitle: 'I kategorija • 12–14 min',
    icon: Award,
    color: 'from-slate-800 to-emerald-800',
    greeting:
      'Laba diena! Aš esu egzaminuotoja Aistė. Šiandien laikysime A2 pirmosios kategorijos kalbėjimo egzaminą. Paspauskite „Live“, kad pradėtume interviu lietuvių kalba.',
    greetingEn:
      'Good day! I am examiner Aistė. Tap Live to start your 12–14 minute A2 oral exam simulation in standard Lithuanian.',
    tip: 'Use past (Būtasis kartinis) and future (Būsimasis) tenses, connectors (nes, todėl, bet), and polite Jūs register.',
    initialSuggestions: [
      { lt: 'Laba diena! Esu pasiruošęs A2 kalbėjimo egzaminui.', en: 'Good day! I am ready for the A2 speaking exam.' },
      { lt: 'Praeitą savaitgalį lankiausi Kaune su draugais.', en: 'Last weekend I visited Kaunas with friends.' },
      { lt: 'Baigkime egzaminą ir pateikite įvertinimą.', en: 'Let us finish the exam and provide the evaluation.' },
    ],
  },
  {
    id: 'cafe' as ScenarioType,
    title: 'Kavinėje',
    subtitle: 'Vilnius Old Town Café',
    icon: Coffee,
    color: 'from-amber-500 to-orange-600',
    greeting: 'Laba diena! Sveiki atvykę į mūsų senamiesčio kavinę. Ką šiandien norėtumėte užsisakyti?',
    greetingEn: 'Good day! Welcome to our Old Town café. What would you like to order today?',
    tip: '„Norėčiau...“ (I would like...) is the polite way to order coffee or pastries.',
    initialSuggestions: [
      { lt: 'Norėčiau juodos kavos ir šakočio, prašom.', en: 'I would like black coffee and šakotis, please.' },
      { lt: 'Kavos su pienu ir vandens, prašau.', en: 'Coffee with milk and water, please.' },
      { lt: 'Kiek kainuoja kapučinas?', en: 'How much does a cappuccino cost?' },
    ],
  },
  {
    id: 'market' as ScenarioType,
    title: 'Halės Turgus',
    subtitle: 'Historic Market Hall',
    icon: ShoppingBag,
    color: 'from-emerald-500 to-teal-600',
    greeting: 'Laba diena! Žiūrėkite, kokios šviežios braškės ir kaimiškas varškės sūris! Kuo galiu padėti?',
    greetingEn: 'Good day! Look at these fresh strawberries and farmer cheese! How can I help you?',
    tip: 'Ask prices with „Kiek kainuoja...?“ (How much does ... cost?).',
    initialSuggestions: [
      { lt: 'Kiek kainuoja braškės?', en: 'How much do strawberries cost?' },
      { lt: 'Norėčiau vieno kilogramo šilauogių.', en: 'I would like one kilogram of blueberries.' },
      { lt: 'Ar galima paragauti šio sūrio?', en: 'May I taste this cheese?' },
    ],
  },
  {
    id: 'directions' as ScenarioType,
    title: 'Klausiant kelio',
    subtitle: 'Vilnius City Center',
    icon: Compass,
    color: 'from-blue-500 to-indigo-600',
    greeting: 'Laba diena! Ar jūs pasiklydote? Kur norite nueiti Vilniuje?',
    greetingEn: 'Good day! Are you lost? Where do you want to go in Vilnius?',
    tip: 'Directions: „tiesiai“ (straight), „į kairę“ (left), „į dešinę“ (right).',
    initialSuggestions: [
      { lt: 'Atsiprašau, kur yra Katedros aikštė?', en: 'Excuse me, where is Cathedral Square?' },
      { lt: 'Kaip nueiti iki Gedimino pilies?', en: 'How do I walk to Gediminas Castle?' },
      { lt: 'Ar čia toli nuo geležinkelio stoties?', en: 'Is it far from the railway station?' },
    ],
  },
  {
    id: 'free' as ScenarioType,
    title: 'Draugiškas pokalbis',
    subtitle: 'Conversational Tutor',
    icon: MessageCircle,
    color: 'from-purple-500 to-pink-600',
    greeting: 'Labas! Labai džiaugiuosi tave matydama. Kaip šiandien sekasi mokytis lietuvių kalbos?',
    greetingEn: 'Hello! Very glad to see you. How is learning Lithuanian going today?',
    tip: 'Reply with „Puikiai!“ (Great!), „Gerai“ (Good), or „Šiaip sau“ (So-so).',
    initialSuggestions: [
      { lt: 'Labas! Sekasi labai gerai, ačiū!', en: 'Hello! Going very well, thank you!' },
      { lt: 'Lietuvių kalba labai graži, bet nelengva!', en: 'Lithuanian is very beautiful, but not easy!' },
      { lt: 'Aš esu studentas ir gyvenu Vilniuje.', en: 'I am a student and I live in Vilnius.' },
    ],
  },
  {
    id: 'custom' as ScenarioType,
    title: 'Tinkinta tema',
    subtitle: 'Custom Roleplay & Scenarios',
    icon: Sliders,
    color: 'from-rose-500 to-red-600',
    greeting: 'Sveiki! Aš esu pasiruošusi kalbėtis bet kokia jūsų pasirinkta tema. Apie ką norėtumėte pasikalbėti?',
    greetingEn: 'Hello! I am ready to talk on any topic of your choice. What would you like to discuss?',
    tip: 'You can customize the situation, topic, and AI roleplay partner anytime!',
    initialSuggestions: [
      { lt: 'Norėčiau išsinuomoti butą Vilniuje.', en: 'I would like to rent an apartment in Vilnius.' },
      { lt: 'Noriu pasikalbėti apie apsilankymą pas gydytoją.', en: 'I want to talk about visiting a doctor.' },
      { lt: 'Praktikuokime darbo pokalbį lietuviškai.', en: 'Let us practice a job interview in Lithuanian.' },
    ],
  },
];

function convertToTutorMessages(msgs: Message[], lastSuggestions?: Suggestion[]): TutorMessage[] {
  return msgs.map((m, idx) => ({
    id: m.id,
    sender: m.role === 'user' ? 'user' : 'aiste',
    text: m.textLt,
    translation: m.textEn,
    suggestions:
      idx === msgs.length - 1 && lastSuggestions && lastSuggestions.length > 0
        ? lastSuggestions.map((s) => s.lt)
        : undefined,
    timestamp: m.timestamp,
  }));
}

function convertFromTutorMessages(tMsgs: TutorMessage[]): { messages: Message[]; suggestions: Suggestion[] } {
  const loadedMessages: Message[] = tMsgs.map((tm) => ({
    id: tm.id,
    role: tm.sender === 'user' ? 'user' : 'assistant',
    textLt: tm.text,
    textEn: tm.translation,
    timestamp: tm.timestamp,
  }));

  const lastAssistantWithSuggestions = [...tMsgs]
    .reverse()
    .find((m) => m.sender !== 'user' && m.suggestions && m.suggestions.length > 0);

  const loadedSuggestions: Suggestion[] = lastAssistantWithSuggestions?.suggestions
    ? lastAssistantWithSuggestions.suggestions.map((lt) => ({ lt, en: '' }))
    : [
        { lt: 'Kaip sekasi?', en: 'How are you?' },
        { lt: 'Papasakok apie Lietuvą 🇱🇹', en: 'Tell me about Lithuania' },
        { lt: 'Išmokyk mane naują žodį', en: 'Teach me a new word' },
      ];

  return { messages: loadedMessages, suggestions: loadedSuggestions };
}

function formatSessionDate(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function TutorPage() {
  const { recordVoiceDrill } = useGame();
  const { user } = useAuth();
  const [completedModuleIds, setCompletedModuleIds] = useState<string[]>([]);

  useEffect(() => {
    if (!user?.uid) {
      setCompletedModuleIds([]);
      return;
    }
    let mounted = true;
    loadCurriculumProgress(user.uid).then((records) => {
      if (!mounted) return;
      const passedIds = Object.values(records)
        .filter((r) => r.passed)
        .map((r) => r.moduleId);
      setCompletedModuleIds(passedIds);
    });
    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const handleExamScoreSubmitted = (score: NsaExamScorePayload) => {
    if (user?.uid) {
      void saveNsaExamAttempt(user.uid, score);
    }
    const scorecardMsg: Message = {
      id: createMessageId('nsa-scorecard'),
      role: 'assistant',
      textLt: score.passed
        ? `Sveikiname! Jūs išlaikėte NŠA ${score.targetLevel} kalbėjimo egzaminą (${score.overallScore}%).`
        : `Ačiū už pokalbį! Jūsų NŠA ${score.targetLevel} rezultatas — ${score.overallScore}%. Peržiūrėkite rekomendacijas žemiau.`,
      textEn: `NŠA ${score.targetLevel} Oral Exam Evaluation completed.`,
      timestamp: getCurrentTimestamp(),
      examScore: score,
    };
    setMessages((prev) => [...prev, scorecardMsg]);
    recordVoiceDrill(score.passed ? 50 : 20, `nsa_speaking_${score.targetLevel.toLowerCase()}`);
    setIsLiveCallOpen(false);
  };
  useActiveTimer(true);
  const [scenario, setScenario] = useState<ScenarioType>('free-chat');
  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'init-1',
      role: 'assistant',
      textLt: INITIAL_AISTE_GREETING,
      textEn: INITIAL_AISTE_TRANSLATION,
      tip: 'Feel free to speak about any topic! Aistė adapts to your level and gently corrects mistakes.',
      timestamp: '12:00',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>(() => [
    { lt: 'Kaip sekasi?', en: 'How are you?' },
    { lt: 'Papasakok apie Lietuvą 🇱🇹', en: 'Tell me about Lithuania' },
    { lt: 'Išmokyk mane naują žodį', en: 'Teach me a new word' },
  ]);
  const [showEnglishMap, setShowEnglishMap] = useState<Record<string, boolean>>({});
  const [translatingMap, setTranslatingMap] = useState<Record<string, boolean>>({});
  const inFlightTranslationsRef = useRef<Set<string>>(new Set());
  const [isRecording, setIsRecording] = useState(false);
  const [audioPlayingId, setAudioPlayingId] = useState<string | null>(null);

  // Active chat session & history drawer states
  const [activeSessionId, setActiveSessionIdState] = useState<string>('');
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [sessionsList, setSessionsList] = useState<TutorSession[]>([]);

  // Auto-speak voice mode (off by default to prevent passive /api/tts bursts)
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isSlowSpeed, setIsSlowSpeed] = useState(false);

  // Long-term tutor memory
  const [memory, setMemory] = useState<TutorMemory>(() => getTutorMemory());
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [editingLearnerName, setEditingLearnerName] = useState('');
  const [learnedFactToast, setLearnedFactToast] = useState<string | null>(null);

  // Saved phrases & 5-turn mission recap state
  const [savedPhrases, setSavedPhrases] = useState<SavedPhrase[]>(() => getSavedPhrases());
  const [showMissionRecap, setShowMissionRecap] = useState(false);
  const missionAwardedSessionsRef = useRef<Set<string>>(new Set());

  // Custom scenario settings
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [customTopic, setCustomTopic] = useState('Buto nuoma Vilniuje (Apartment Rental)');
  const [customRole, setCustomRole] = useState('Nuomotojas (Landlord)');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scenarioDropdownRef = useRef<HTMLDivElement>(null);
  const mobileScenarioDropdownRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  // UI modal and dropdown states
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isLiveCallOpen, setIsLiveCallOpen] = useState(false);
  const [scenarioDropdownOpen, setScenarioDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [expandedTips, setExpandedTips] = useState<Record<string, boolean>>({});

  const toggleTip = (msgId: string) => {
    setExpandedTips((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktopScenario = scenarioDropdownRef.current?.contains(target);
      const inMobileScenario = mobileScenarioDropdownRef.current?.contains(target);
      if (!inDesktopScenario && !inMobileScenario) {
        setScenarioDropdownOpen(false);
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentScenario = SCENARIOS.find((s) => s.id === scenario) || SCENARIOS[0];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Record session in tutor memory and load active chat session on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      const updated = recordNewSession(currentScenario.title);
      setMemory(updated);
      setEditingLearnerName(updated.learnerName || '');

      const allSessions = getSessions();
      const storedActiveId = getActiveSessionId();
      let currentSession: TutorSession | null = null;

      if (storedActiveId) {
        currentSession = allSessions.find((s) => s.id === storedActiveId) || null;
      }

      if (!currentSession) {
        if (allSessions.length > 0) {
          currentSession = allSessions[0];
        } else {
          currentSession = createNewSession();
        }
      }

      setActiveSessionId(currentSession.id);
      setActiveSessionIdState(currentSession.id);
      setSessionsList(getSessions());

      if (currentSession.messages && currentSession.messages.length > 0) {
        const { messages: restoredMsgs, suggestions: restoredSuggs } = convertFromTutorMessages(
          currentSession.messages
        );
        setMessages(restoredMsgs);
        setSuggestions(restoredSuggs);
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [currentScenario.title]);

  // Clear toast after 4s
  useEffect(() => {
    if (!learnedFactToast) return;
    const timer = setTimeout(() => {
      setLearnedFactToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [learnedFactToast]);

  // Cross-device Firestore sync for tutor memory, sessions, and saved phrases
  useEffect(() => {
    if (!user?.uid) return;
    let mounted = true;
    const uid = user.uid;

    void Promise.all([
      syncTutorMemoryFromCloud(uid),
      syncTutorSessionsFromCloud(uid),
      syncSavedPhrasesFromCloud(uid),
    ]).then(([mergedMemory, mergedSessions, mergedPhrases]) => {
      if (!mounted) return;
      setMemory(mergedMemory);
      setEditingLearnerName(mergedMemory.learnerName || '');
      setSessionsList(mergedSessions);
      setSavedPhrases(mergedPhrases);
    });

    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const savedPhraseIds = new Set(savedPhrases.map((p) => p.id));

  const handleToggleSavePhrase = (msg: Message) => {
    const cleanLt = msg.textLt.trim();
    if (!cleanLt) return;
    const phraseId = makePhraseId(cleanLt);
    sounds.playClick();
    if (savedPhraseIds.has(phraseId)) {
      setSavedPhrases(removeSavedPhrase(phraseId, user?.uid));
    } else {
      setSavedPhrases(
        savePhrase(
          {
            lt: cleanLt,
            en: msg.textEn || '',
            note: `Saved from Aistė (${currentScenario.title.replace(/^✨\s*/, '')})`,
          },
          user?.uid
        )
      );
    }
  };

  // Audio Playout
  const handlePlayAudio = (msgId: string, text: string, slowOverride?: boolean) => {
    try {
      setAudioPlayingId(msgId);
      const slow = slowOverride !== undefined ? slowOverride : isSlowSpeed;
      sounds.speak(text, {
        slow,
        onEnd: () => {
          setAudioPlayingId(null);
        },
      });
    } catch (err) {
      console.warn('Audio play error:', err);
      setAudioPlayingId(null);
    }
  };

  // Fetch and cache English translation for an Aistė message (background or on-demand)
  const translateAssistantMessage = async (
    messageId: string,
    textLt: string,
    revealAfter = false
  ) => {
    const cleanText = textLt.trim();
    if (!cleanText) return;
    if (inFlightTranslationsRef.current.has(messageId)) {
      if (revealAfter) {
        setShowEnglishMap((prev) => ({ ...prev, [messageId]: true }));
      }
      return;
    }

    inFlightTranslationsRef.current.add(messageId);
    setTranslatingMap((prev) => ({ ...prev, [messageId]: true }));

    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText }),
      });

      if (!res.ok) return;
      const data = (await res.json()) as { translation?: string };
      const translation = data.translation?.trim();
      if (!translation) return;

      setMessages((prev) => {
        let changed = false;
        const next = prev.map((m) => {
          if (m.id === messageId) {
            changed = true;
            return { ...m, textEn: translation };
          }
          return m;
        });

        if (changed) {
          const currentSessionId = activeSessionId || getActiveSessionId();
          if (currentSessionId) {
            const stored = getSession(currentSessionId);
            saveSession({
              id: currentSessionId,
              title: stored?.title || 'Live Call with Aistė',
              createdAt: stored?.createdAt || getTimestampNow(),
              updatedAt: getTimestampNow(),
              messages: convertToTutorMessages(next),
            });
            setSessionsList(getSessions());
          }
        }
        return next;
      });

      if (revealAfter) {
        setShowEnglishMap((prev) => ({ ...prev, [messageId]: true }));
      }
    } catch (err) {
      console.warn('Translation fetch error:', err);
    } finally {
      inFlightTranslationsRef.current.delete(messageId);
      setTranslatingMap((prev) => {
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
    }
  };

  // Toggle English translation visibility (triggers on-demand translation if missing)
  const toggleEnglish = (msg: Message) => {
    const currentlyVisible = Boolean(showEnglishMap[msg.id]);
    if (currentlyVisible) {
      setShowEnglishMap((prev) => ({ ...prev, [msg.id]: false }));
      return;
    }

    setShowEnglishMap((prev) => ({ ...prev, [msg.id]: true }));
    if (!msg.textEn?.trim() && msg.textLt?.trim()) {
      void translateAssistantMessage(msg.id, msg.textLt, true);
    }
  };

  const getTutorAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (user) {
      try {
        const token = await user.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // Proceed without token; server will enforce auth if configured
      }
    }
    return headers;
  };

  // Initialize custom scenario via API with long-term memory
  const initCustomScenario = async (topic: string, role: string) => {
    setLoading(true);
    setShowEnglishMap({});
    try {
      const memoryPrompt = formatTutorMemoryPrompt(getTutorMemory());
      const headers = await getTutorAuthHeaders();
      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          scenario: 'custom',
          customTopic: topic,
          customRole: role,
          isInitial: true,
          learnerMemory: memoryPrompt,
          completedModuleIds,
        }),
      });

      const data = await res.json();
      if (res.status === 401) {
        setMessages([
          {
            id: createMessageId('init-custom-auth'),
            role: 'assistant',
            textLt: data.reply || 'Prašome prisijungti, kad galėtumėte kalbėtis su Aiste.',
            textEn: data.translation || 'Please sign in to chat with Aistė.',
            timestamp: getCurrentTimestamp(),
          },
        ]);
        return;
      }
      const reply = data.reply || data.replyLithuanian || '';
      const translation = data.translation || data.replyEnglish || '';
      const assistantMsg: Message = {
        id: createMessageId('init-custom'),
        role: 'assistant',
        textLt: reply,
        textEn: translation,
        tip: data.grammarTip,
        timestamp: getCurrentTimestamp(),
      };

      setMessages([assistantMsg]);
      const rawSuggestions = data.suggestions || data.suggestedReplies || [];
      const normalizedSuggestions: Suggestion[] = rawSuggestions.map(
        (item: string | { lt: string; en?: string }) =>
          typeof item === 'string' ? { lt: item, en: '' } : { lt: item.lt, en: item.en || '' }
      );
      if (normalizedSuggestions.length > 0) {
        setSuggestions(normalizedSuggestions);
      }

      if (autoSpeak) {
        handlePlayAudio(assistantMsg.id, assistantMsg.textLt);
      }
    } catch (err) {
      console.error('Error starting custom scenario:', err);
      const fallbackMsg: Message = {
        id: createMessageId('init-custom-fallback'),
        role: 'assistant',
        textLt: `Laba diena! Esu pasiruošusi kalbėtis tema: ${topic}. Kuo galiu jums padėti?`,
        textEn: `Good day! I am ready to converse about: ${topic}. How can I help you?`,
        tip: '„Kuo galiu padėti?“ means "How can I help you?".',
        timestamp: getCurrentTimestamp(),
      };
      setMessages([fallbackMsg]);
    } finally {
      setLoading(false);
    }
  };

  // Apply custom setup from modal
  const handleApplyCustomScenario = (topic: string, role: string) => {
    setCustomTopic(topic);
    setCustomRole(role);
    setIsCustomModalOpen(false);
    setScenario('custom');
    initCustomScenario(topic, role);
  };

  // Select a scenario
  const handleSelectScenario = (scId: ScenarioType) => {
    if (scId === 'custom') {
      setIsCustomModalOpen(true);
      return;
    }
    setScenario(scId);
    const target = SCENARIOS.find((s) => s.id === scId) || SCENARIOS[0];
    const initialMsg: Message = {
      id: createMessageId(`init-${scId}`),
      role: 'assistant',
      textLt: target.greeting,
      textEn: target.greetingEn,
      tip: target.tip,
      timestamp: getCurrentTimestamp(),
    };
    setMessages([initialMsg]);
    setSuggestions(target.initialSuggestions);
    setShowEnglishMap({});
    setShowMissionRecap(false);
    recordNewSession(target.title);

    // Create and save new session for selected scenario
    const newSession = createNewSession(target.title.replace(/^✨\s*/, ''));
    newSession.messages = [
      {
        id: initialMsg.id,
        sender: 'aiste',
        text: initialMsg.textLt,
        translation: initialMsg.textEn,
        suggestions: target.initialSuggestions.map((s) => s.lt),
        timestamp: initialMsg.timestamp,
      },
    ];
    saveSession(newSession);
    setActiveSessionId(newSession.id);
    setActiveSessionIdState(newSession.id);
    setSessionsList(getSessions());

    if (autoSpeak) {
      handlePlayAudio(initialMsg.id, initialMsg.textLt);
    }
  };

  // Start new clean chat session (+ Naujas)
  const handleNewChat = () => {
    const current = activeSessionId ? getSession(activeSessionId) : null;
    const hasUserMessage = current?.messages.some((m) => m.sender === 'user');

    // If the user hasn't sent any messages in the current session, do not create a duplicate
    if (current && !hasUserMessage) {
      setIsHistoryDrawerOpen(false);
      return;
    }

    // 1. Archive active session: auto-title from first user message if still default
    if (current && (current.title === 'New Conversation' || current.title === 'Naujas pokalbis' || !current.title)) {
      const firstUser = current.messages.find((m) => m.sender === 'user');
      if (firstUser) {
        const autoTitle =
          firstUser.text.length > 30 ? `${firstUser.text.slice(0, 30)}...` : firstUser.text;
        saveSession({ ...current, title: autoTitle });
      }
    }

    // 2. Create clean session
    const newSession = createNewSession();
    setActiveSessionId(newSession.id);
    setActiveSessionIdState(newSession.id);
    setSessionsList(getSessions());

    // 3. Reset active state
    const { messages: freshMsgs, suggestions: freshSuggs } = convertFromTutorMessages(
      newSession.messages
    );
    setMessages(freshMsgs);
    setSuggestions(freshSuggs);
    setShowEnglishMap({});
    setShowMissionRecap(false);
    setInputText('');
    setScenario('free-chat');

    if (autoSpeak && freshMsgs[0]) {
      handlePlayAudio(freshMsgs[0].id, freshMsgs[0].textLt);
    }
  };

  // Switch to another session from history drawer
  const handleSelectSession = (targetSession: TutorSession) => {
    setActiveSessionId(targetSession.id);
    setActiveSessionIdState(targetSession.id);
    const { messages: restoredMsgs, suggestions: restoredSuggs } = convertFromTutorMessages(
      targetSession.messages
    );
    setMessages(restoredMsgs);
    setSuggestions(restoredSuggs);
    setShowEnglishMap({});
    setShowMissionRecap(false);
    setIsHistoryDrawerOpen(false);
  };

  // Delete a session
  const handleDeleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    deleteSession(id);
    if (user?.uid) {
      void deleteSessionFromCloud(user.uid, id);
    }
    const updated = getSessions();
    setSessionsList(updated);

    if (activeSessionId === id) {
      if (updated.length > 0) {
        handleSelectSession(updated[0]);
      } else {
        handleNewChat();
      }
    }
  };

  // Restart conversation
  const handleRestart = () => {
    if (scenario === 'custom') {
      initCustomScenario(customTopic, customRole);
    } else {
      handleNewChat();
    }
  };

  // Speech Recognition
  const toggleSpeechRecognition = () => {
    if (isRecording) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const SpeechRecognition = getSpeechRecognitionClass();

    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Please use Google Chrome or Edge.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'lt-LT';
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsRecording(true);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = (e: unknown) => {
        console.warn('Speech error:', e);
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.warn('Speech recognition initiation error:', err);
      setIsRecording(false);
    }
  };

  // Send message
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || loading) return;

    setInputText('');
    setSuggestions([]);

    const userMsg: Message = {
      id: createMessageId('usr'),
      role: 'user',
      textLt: text,
      timestamp: getCurrentTimestamp(),
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setLoading(true);

    // Auto-title session if it's the first user message
    let currentSessionId = activeSessionId;
    let activeSession = currentSessionId ? getSession(currentSessionId) : null;
    if (!activeSession) {
      const fresh = createNewSession();
      currentSessionId = fresh.id;
      setActiveSessionId(fresh.id);
      setActiveSessionIdState(fresh.id);
      activeSession = fresh;
    }

    const latestStoredSession = currentSessionId ? getSession(currentSessionId) : null;
    const isDefaultTitle =
      !latestStoredSession?.title ||
      latestStoredSession.title === 'New Conversation' ||
      latestStoredSession.title === 'Naujas pokalbis';
    const sessionTitle = isDefaultTitle
      ? (text.length > 32 ? `${text.slice(0, 32)}...` : text)
      : latestStoredSession.title;

    // Save immediate user message to active session
    saveSession({
      id: currentSessionId,
      title: sessionTitle,
      createdAt: latestStoredSession?.createdAt || activeSession.createdAt || getTimestampNow(),
      updatedAt: getTimestampNow(),
      messages: convertToTutorMessages(newHistory),
    });
    setSessionsList(getSessions());

    try {
      const historyPayload = messages.map((m) => ({
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        text: m.textLt,
      }));

      const memoryPrompt = formatTutorMemoryPrompt(getTutorMemory());
      const headers = await getTutorAuthHeaders();

      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          scenario,
          customTopic,
          customRole,
          learnerMemory: memoryPrompt,
          completedModuleIds,
        }),
      });

      const data = await res.json();

      if (res.status === 401) {
        const authMsg: Message = {
          id: createMessageId('ast-auth'),
          role: 'assistant',
          textLt: data.reply || 'Prašome prisijungti, kad galėtumėte kalbėtis su Aiste.',
          textEn: data.translation || 'Please sign in to chat with Aistė.',
          timestamp: getCurrentTimestamp(),
        };
        setMessages([...newHistory, authMsg]);
        return;
      }

      const reply = data.reply || data.replyLithuanian || '';
      const translation = data.translation || data.replyEnglish || '';

      const assistantMsg: Message = {
        id: createMessageId('ast'),
        role: 'assistant',
        textLt: reply,
        textEn: translation,
        tip: data.grammarTip,
        timestamp: getCurrentTimestamp(),
      };

      const finalMessages = [...newHistory, assistantMsg];
      setMessages(finalMessages);

      // Normalize suggestions to Suggestion[] ({ lt: string, en: string })
      const rawSuggestions = data.suggestions || data.suggestedReplies || [];
      const normalizedSuggestions: Suggestion[] = rawSuggestions.map(
        (item: string | { lt: string; en?: string }) =>
          typeof item === 'string' ? { lt: item, en: '' } : { lt: item.lt, en: item.en || '' }
      );
      setSuggestions(normalizedSuggestions);

      // Save complete session with assistant reply and suggestions
      const sessionForSave = currentSessionId ? getSession(currentSessionId) : null;
      const completedSession: TutorSession = {
        id: currentSessionId,
        title: sessionForSave?.title || sessionTitle,
        createdAt: sessionForSave?.createdAt || latestStoredSession?.createdAt || activeSession.createdAt || getTimestampNow(),
        updatedAt: getTimestampNow(),
        messages: convertToTutorMessages(finalMessages, normalizedSuggestions),
      };
      saveSession(completedSession);
      if (user?.uid) {
        void saveSessionToCloud(user.uid, completedSession);
      }
      setSessionsList(getSessions());

      // Automatically speak the response if autoSpeak is on
      if (autoSpeak) {
        handlePlayAudio(assistantMsg.id, assistantMsg.textLt);
      }

      // Memory Extraction Update
      if (data.extractedFact) {
        const updated = addLearnerFact(data.extractedFact);
        setMemory(updated);
        setLearnedFactToast(data.extractedFact);
        if (user?.uid) void syncTutorMemoryToCloud(user.uid, updated);
      }
      if (data.extractedName) {
        const updated = setLearnerName(data.extractedName);
        setMemory(updated);
        setEditingLearnerName(updated.learnerName || '');
        if (user?.uid) void syncTutorMemoryToCloud(user.uid, updated);
      }

      // Reward XP & track voice drill progress for active AI tutor practice!
      recordVoiceDrill(5, `tutor_${scenario}`);

      // Trigger 5-turn scenario mission completion bonus once per session
      const completedUserTurns = finalMessages.filter((m) => m.role === 'user').length;
      if (
        completedUserTurns >= 5 &&
        scenario !== 'nsa-exam-a1' &&
        scenario !== 'nsa-exam-a2' &&
        !missionAwardedSessionsRef.current.has(currentSessionId)
      ) {
        missionAwardedSessionsRef.current.add(currentSessionId);
        recordVoiceDrill(25, `tutor_mission_${scenario}`);
        setShowMissionRecap(true);
      }
    } catch (err) {
      console.error('Error fetching tutor response:', err);
    } finally {
      setLoading(false);
    }
  };

  // Append spoken turns from Aistė Live Call into active chat history
  const handleLiveTurnCommitted = ({
    userText,
    assistantText,
  }: {
    userText?: string;
    assistantText?: string;
  }) => {
    const appended: Message[] = [];
    let assistantMsgId: string | null = null;
    if (userText) {
      appended.push({
        id: createMessageId('live-usr'),
        role: 'user',
        textLt: userText,
        timestamp: getCurrentTimestamp(),
      });
    }
    if (assistantText) {
      assistantMsgId = createMessageId('live-ast');
      appended.push({
        id: assistantMsgId,
        role: 'assistant',
        textLt: assistantText,
        timestamp: getCurrentTimestamp(),
      });
    }
    if (appended.length === 0) return;

    setMessages((prev) => {
      const next = [...prev, ...appended];
      const currentSessionId = activeSessionId || getActiveSessionId();
      if (currentSessionId) {
        const stored = getSession(currentSessionId);
        const isDefaultTitle =
          !stored?.title ||
          stored.title === 'New Conversation' ||
          stored.title === 'Naujas pokalbis';
        const sessionTitle =
          isDefaultTitle && userText
            ? userText.length > 32
              ? `${userText.slice(0, 32)}...`
              : userText
            : stored?.title || 'Live Call with Aistė';

        const updatedLiveSession: TutorSession = {
          id: currentSessionId,
          title: sessionTitle,
          createdAt: stored?.createdAt || getTimestampNow(),
          updatedAt: getTimestampNow(),
          messages: convertToTutorMessages(next),
        };
        saveSession(updatedLiveSession);
        if (user?.uid) {
          void saveSessionToCloud(user.uid, updatedLiveSession);
        }
        setSessionsList(getSessions());
      }
      return next;
    });

    // Lightweight background translation after Live voice turn commits (zero voice latency)
    if (assistantMsgId && assistantText) {
      void translateAssistantMessage(assistantMsgId, assistantText, false);
    }

    if (userText) {
      recordVoiceDrill(5, `live_call_${scenario}`);
    }
  };

  // Remove a single memory fact
  const handleRemoveFact = (factIndex: number) => {
    const updatedFacts = memory.facts.filter((_, i) => i !== factIndex);
    const updated = { ...memory, facts: updatedFacts };
    saveTutorMemory(updated);
    setMemory(updated);
    if (user?.uid) void syncTutorMemoryToCloud(user.uid, updated);
  };

  // Save student name from memory modal
  const handleSaveLearnerName = () => {
    const updated = setLearnerName(editingLearnerName);
    setMemory(updated);
    if (user?.uid) void syncTutorMemoryToCloud(user.uid, updated);
  };

  // Clear memory
  const handleResetMemory = () => {
    if (confirm('Ar tikrai norite išvalyti visą mokytojos atmintį? (Reset all tutor memory?)')) {
      const reset = clearTutorMemory();
      setMemory(reset);
      setEditingLearnerName('');
      if (user?.uid) void syncTutorMemoryToCloud(user.uid, reset);
    }
  };

  const savedHistoryCount = sessionsList.filter(
    (s) => s.id !== activeSessionId && s.messages.some((m) => m.sender === 'user')
  ).length;

  const filteredSessions = sessionsList.filter((s) => {
    if (!historySearchQuery.trim()) return true;
    const q = historySearchQuery.toLowerCase();
    const matchTitle = (s.title || '').toLowerCase().includes(q);
    const matchMessages = (s.messages || []).some(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.translation && m.translation.toLowerCase().includes(q))
    );
    return matchTitle || matchMessages;
  });

  const userTurnCount = messages.filter((m) => m.role === 'user').length;
  const sessionPoints = userTurnCount * 10;
  const MISSION_TARGET = 5;
  const missionTurns = Math.min(userTurnCount, MISSION_TARGET);
  const sessionGrammarTipsCount = messages.filter((m) => m.role === 'assistant' && Boolean(m.tip)).length;
  const activeScenarioLabel =
    scenario === 'custom'
      ? customTopic.split('(')[0].trim()
      : currentScenario.title.replace(/^✨\s*/, '');

  return (
    <div className="flex flex-col h-[100dvh] md:h-[calc(100vh-65px)] pb-16 md:pb-0 max-w-4xl w-full mx-auto overflow-hidden bg-slate-50 relative select-none">
      {/* 1A. Clean 56px Mobile Header (< md) */}
      <header className="sticky top-0 w-full h-14 px-4 flex md:hidden items-center justify-between gap-2 bg-white/95 backdrop-blur-md border-b border-zinc-200/80 z-30 shrink-0">
        {/* Left: Minimal Topic Selector (clean typography, no sparkle icon, no truncation) */}
        <div className="relative min-w-0" ref={mobileScenarioDropdownRef}>
          <button
            type="button"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setScenarioDropdownOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 py-1.5 pr-1 rounded-lg text-sm font-semibold tracking-tight text-zinc-900 hover:text-zinc-700 active:opacity-75 transition cursor-pointer whitespace-nowrap"
            aria-expanded={scenarioDropdownOpen}
            aria-haspopup="true"
          >
            <span>{activeScenarioLabel}</span>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
                scenarioDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {scenarioDropdownOpen && (
            <div className="absolute top-full left-0 mt-1.5 w-[min(19rem,calc(100vw-2rem))] rounded-2xl bg-white border border-zinc-200 shadow-xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Choose Scenario
              </div>
              <div className="space-y-1">
                {SCENARIOS.map((sc) => {
                  const Icon = sc.icon;
                  const isSelected = sc.id === scenario;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        handleSelectScenario(sc.id);
                        setScenarioDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-950 font-semibold border border-emerald-200/80'
                          : 'hover:bg-zinc-50 text-zinc-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${sc.color} text-white flex items-center justify-center shrink-0 shadow-xs`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{sc.title.replace(/^✨\s*/, '')}</div>
                          <div className="text-[10px] text-zinc-400 truncate">{sc.subtitle}</div>
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-emerald-600 shrink-0 ml-2" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Refined Live Pill + New Chat (+) + More (⋯) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setIsMobileMenuOpen(false);
              setIsLiveCallOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-white text-xs font-semibold transition cursor-pointer shrink-0"
            title="Live Voice Call with Aistė"
          >
            <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
            <span>Live</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMobileMenuOpen(false);
              handleNewChat();
            }}
            className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200/80 active:scale-95 text-zinc-700 flex items-center justify-center transition cursor-pointer shrink-0"
            title="New Chat"
            aria-label="New Chat"
          >
            <Plus className="w-4 h-4 stroke-[2.25]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setScenarioDropdownOpen(false);
              setSessionsList(getSessions());
              setIsMobileMenuOpen(true);
            }}
            className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200/80 active:scale-95 text-zinc-700 flex items-center justify-center transition cursor-pointer shrink-0"
            title="More options"
            aria-label="More options"
            aria-expanded={isMobileMenuOpen}
            aria-haspopup="dialog"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Bottom Sheet for More Menu (Chat History, Session Points, Tutor Settings) */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={mobileMenuRef}
            role="dialog"
            aria-modal="true"
            aria-label="Tutor options"
            className="relative w-full max-w-md bg-white rounded-t-3xl border-t border-zinc-200 shadow-2xl px-4 pt-3 pb-8 z-10 animate-in slide-in-from-bottom duration-200"
          >
            {/* Grab Handle */}
            <div className="w-10 h-1 rounded-full bg-zinc-300 mx-auto mb-4" />

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setSessionsList(getSessions());
                  setIsHistoryDrawerOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-semibold text-zinc-900 hover:bg-zinc-100/80 active:bg-zinc-100 transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                    <History className="w-4 h-4" />
                  </span>
                  <span>Chat History</span>
                </span>
                {savedHistoryCount > 0 && (
                  <span className="min-w-[22px] h-5.5 px-2 bg-zinc-900 text-white text-xs font-bold rounded-full flex items-center justify-center">
                    {savedHistoryCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsMemoryModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-semibold text-zinc-900 hover:bg-zinc-100/80 active:bg-zinc-100 transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                    <Brain className="w-4 h-4" />
                  </span>
                  <span>Session Points</span>
                </span>
                <span className="text-xs font-bold text-purple-700 bg-purple-50 border border-purple-200/70 px-2.5 py-1 rounded-full whitespace-nowrap">
                  {sessionPoints} pts
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsSettingsModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-semibold text-zinc-900 hover:bg-zinc-100/80 active:bg-zinc-100 transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                    <Settings className="w-4 h-4" />
                  </span>
                  <span>Tutor Settings</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1B. Desktop Sub-Header Scenario Dock (md and up) */}
      <header className="sticky top-0 w-full px-4 py-2 bg-slate-50/80 border-b border-slate-200/80 hidden md:flex items-center justify-between backdrop-blur-md shadow-2xs z-30 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {/* Scenario Switcher Dropdown Trigger */}
          <div className="relative shrink-0" ref={scenarioDropdownRef}>
            <button
              type="button"
              onClick={() => setScenarioDropdownOpen((prev) => !prev)}
              className="btn-tactile bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 font-bold text-xs px-3 py-1.5 rounded-full flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
              aria-expanded={scenarioDropdownOpen}
              aria-haspopup="true"
            >
              <currentScenario.icon className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <span className="truncate max-w-[190px]">{activeScenarioLabel}</span>
              <span className="text-slate-400 text-[10px] leading-none shrink-0 ml-0.5">▾</span>
            </button>

            {/* Dropdown Popover */}
            {scenarioDropdownOpen && (
              <div className="absolute top-full left-0 mt-1.5 w-80 rounded-2xl bg-white border-2 border-slate-200 shadow-xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Choose Scenario
                </div>
                <div className="space-y-1">
                  {SCENARIOS.map((sc) => {
                    const Icon = sc.icon;
                    const isSelected = sc.id === scenario;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          handleSelectScenario(sc.id);
                          setScenarioDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition cursor-pointer ${
                          isSelected
                            ? 'bg-sky-50 text-sky-900 font-bold border border-sky-200'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${sc.color} text-white flex items-center justify-center shrink-0 shadow-xs`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{sc.title.replace(/^✨\s*/, '')}</div>
                            <div className="text-[10px] text-slate-400 truncate">{sc.subtitle}</div>
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-sky-600 shrink-0 ml-2" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* New Chat Button (+ New Chat) */}
          <button
            type="button"
            onClick={handleNewChat}
            className="btn-tactile bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs px-3 py-1.5 rounded-full flex items-center gap-1 transition cursor-pointer shadow-xs shrink-0"
            title="Start new chat (+ New Chat)"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="text-xs tracking-tight">+ New Chat</span>
          </button>

          {/* Live Voice Call with Aistė */}
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setIsLiveCallOpen(true);
            }}
            className="btn-tactile bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 active:scale-95 text-slate-950 font-black text-xs px-3 py-1.5 rounded-full flex items-center gap-1.5 transition cursor-pointer shadow-xs shrink-0"
            title="Live Lithuanian Voice Call with Aistė"
          >
            <PhoneCall className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="text-xs tracking-tight">Live Call</span>
          </button>
        </div>

        {/* Right side: History Drawer + Scenario Progress / Fluency Score chip + Settings gear icon */}
        <div className="flex items-center gap-2 shrink-0">
          {/* History Drawer Trigger */}
          <button
            type="button"
            onClick={() => {
              setSessionsList(getSessions());
              setIsHistoryDrawerOpen(true);
            }}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition active:scale-95 cursor-pointer relative"
            title="Chat History"
            aria-label="Chat History"
          >
            <History className="w-4 h-4 text-slate-600" />
            {savedHistoryCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-indigo-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {savedHistoryCount}
              </span>
            )}
          </button>

          {/* Scenario Progress / Fluency Score Chip */}
          <button
            type="button"
            onClick={() => setIsMemoryModalOpen(true)}
            className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 font-black text-xs px-2.5 py-1 rounded-full flex items-center gap-1 whitespace-nowrap transition active:scale-95 cursor-pointer shadow-2xs"
            title="Fluency Score & Aistė's Memory"
          >
            <Brain className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <span>{sessionPoints} pts</span>
          </button>

          {/* Settings Modal Button */}
          <button
            type="button"
            onClick={() => setIsSettingsModalOpen(true)}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition active:scale-95 cursor-pointer"
            title="Tutor settings & audio controls"
          >
            <Settings className="w-4 h-4 text-slate-500" />
          </button>
        </div>
      </header>

      {/* Memory Notification Toast Banner */}
      {learnedFactToast && (
        <div className="shrink-0 px-4 py-1.5 bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-between gap-2 shadow-xs z-20">
          <div className="flex items-center gap-2 min-w-0">
            <Brain className="w-4 h-4 text-violet-200 shrink-0 animate-pulse" />
            <span className="truncate">Aistė remembered: &ldquo;{learnedFactToast}&rdquo;</span>
          </div>
          <button
            type="button"
            onClick={() => setLearnedFactToast(null)}
            className="text-violet-200 hover:text-white p-0.5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Custom scenario active context alert */}
      {scenario === 'custom' && (
        <div className="shrink-0 px-3.5 py-1.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
          <div className="truncate">
            <span className="font-bold">Roleplay: </span>
            <span>{customTopic}</span>
            <span className="text-slate-500 ml-1.5">({customRole})</span>
          </div>
          <button
            type="button"
            onClick={() => setIsCustomModalOpen(true)}
            className="text-[11px] font-bold text-rose-700 hover:text-rose-900 bg-white border border-rose-200 px-2 py-0.5 rounded-lg shrink-0 cursor-pointer shadow-2xs"
          >
            Edit
          </button>
        </div>
      )}

      {/* 5-Turn Mission Progress Strip (for standard & custom conversations) */}
      {scenario !== 'nsa-exam-a1' && scenario !== 'nsa-exam-a2' && (
        <div className="shrink-0 px-3 sm:px-4 py-1.5 bg-white/90 border-b border-slate-200/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-500 truncate">
              Session mission
            </span>
            <span
              className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full border ${
                missionTurns >= MISSION_TARGET
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {missionTurns}/{MISSION_TARGET} turns
            </span>
          </div>
          <div className="flex-1 max-w-[160px] h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${(missionTurns / MISSION_TARGET) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* 2. Main Chat Messages Flow */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 py-3 space-y-3.5 scroll-smooth">
        {(scenario === 'nsa-exam-a1' || scenario === 'nsa-exam-a2') && (
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <GraduationCap className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {scenario === 'nsa-exam-a2'
                    ? 'NŠA Exam • A2 (I kategorija • 12–14 min)'
                    : 'NŠA Exam • A1 (Bazinė kategorija • 10 min)'}
                </div>
                <p className="text-[11px] text-slate-600 truncate">
                  100% standard Lithuanian oral interview • 3 parts • Live rubric scorecard
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsLiveCallOpen(true)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Start Live Exam</span>
            </button>
          </div>
        )}

        {messages.map((msg) => {
          const isAssistant = msg.role === 'assistant';
          const isPlayingThis = audioPlayingId === msg.id;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
            >
              {/* Header with Avatar and Timestamp */}
              {isAssistant ? (
                <div className="flex items-center gap-1.5 mb-1 pl-1">
                  <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-500 flex items-center justify-center text-white text-[10px] font-black shadow-2xs">
                    A
                  </div>
                  <span className="text-xs font-bold text-slate-700">Aistė</span>
                  <span className="text-[10px] text-slate-400 font-medium">• {msg.timestamp}</span>
                </div>
              ) : (
                <div className="flex items-center justify-end gap-1.5 mb-1 pr-1">
                  <span className="text-xs font-bold text-slate-600">You</span>
                  <span className="text-[10px] text-slate-400 font-medium">• {msg.timestamp}</span>
                </div>
              )}

              {/* Speech Bubble or NŠA Exam Scorecard */}
              {msg.examScore ? (
                <NsaExamScorecard score={msg.examScore} />
              ) : isAssistant ? (
                <div className="w-full flex flex-col items-start">
                  <div className="bg-white border-2 border-slate-100 rounded-2xl rounded-tl-sm p-4 shadow-xs relative max-w-[88%] text-slate-800">
                    {/* Top: Full-width Lithuanian dialogue */}
                    <p className="text-sm sm:text-base font-bold text-slate-900 leading-relaxed">
                      {msg.textLt}
                    </p>

                    {/* Middle (conditional): Grammar Hint Callout */}
                    {msg.tip && expandedTips[msg.id] && (
                      <div className="mt-2.5 p-2.5 border border-amber-200/70 bg-amber-50/80 rounded-xl flex items-start gap-1.5 text-xs text-amber-900 animate-in fade-in">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span className="font-medium leading-snug">{msg.tip}</span>
                      </div>
                    )}

                    {/* Middle (conditional): Expanded English translation or inline loading state */}
                    {showEnglishMap[msg.id] && (
                      <div className="bg-slate-50 text-xs text-slate-600 p-2 rounded-xl border border-slate-100 mt-2 animate-in fade-in">
                        {msg.textEn ? (
                          <>&ldquo;{msg.textEn}&rdquo;</>
                        ) : translatingMap[msg.id] ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                            <span>Translating...</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Translation unavailable.</span>
                        )}
                      </div>
                    )}

                    {/* Bottom Action Row */}
                    <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-slate-100">
                      {/* Left: Always show "Show translation" toggle on Aistė's messages */}
                      {msg.textLt ? (
                        <button
                          type="button"
                          onClick={() => toggleEnglish(msg)}
                          disabled={Boolean(translatingMap[msg.id] && showEnglishMap[msg.id])}
                          className="text-[11px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer transition select-none disabled:opacity-60"
                        >
                          {translatingMap[msg.id] && showEnglishMap[msg.id]
                            ? 'Translating...'
                            : showEnglishMap[msg.id]
                            ? 'Hide translation'
                            : 'Show translation'}
                        </button>
                      ) : (
                        <div />
                      )}

                      {/* Right: Action buttons (Normal Audio, Slow 0.75x Audio, Save Phrase & Hint) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayAudio(msg.id, msg.textLt, false)}
                          disabled={isPlayingThis}
                          className={`w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition active:scale-95 cursor-pointer ${
                            isPlayingThis ? 'ring-2 ring-emerald-300 animate-pulse bg-emerald-100 text-emerald-700' : ''
                          }`}
                          title="Play pronunciation"
                          aria-label="Play pronunciation"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePlayAudio(msg.id, msg.textLt, true)}
                          disabled={isPlayingThis}
                          className="h-7 px-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold tabular-nums flex items-center justify-center transition active:scale-95 cursor-pointer"
                          title="Play slowly (0.75×)"
                          aria-label="Play slowly"
                        >
                          0.75×
                        </button>
                        {msg.textLt && (
                          <button
                            type="button"
                            onClick={() => handleToggleSavePhrase(msg)}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition active:scale-95 cursor-pointer ${
                              savedPhraseIds.has(makePhraseId(msg.textLt))
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                            title={
                              savedPhraseIds.has(makePhraseId(msg.textLt))
                                ? 'Saved to Practice flashcards'
                                : 'Save phrase to Practice flashcards'
                            }
                            aria-label="Save phrase to Practice"
                          >
                            {savedPhraseIds.has(makePhraseId(msg.textLt)) ? (
                              <BookmarkCheck className="w-3.5 h-3.5" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {msg.tip && (
                          <button
                            type="button"
                            onClick={() => toggleTip(msg.id)}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition active:scale-95 cursor-pointer ${
                              expandedTips[msg.id]
                                ? 'bg-amber-100 text-amber-700 ring-2 ring-amber-200'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                            title="Toggle grammar hint"
                            aria-label="Toggle grammar hint"
                          >
                            <Lightbulb className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="max-w-[88%] sm:max-w-[75%] bg-emerald-600 text-white rounded-2xl rounded-tr-xs p-3.5 px-4 shadow-2xs text-left">
                  <div className="flex items-start justify-between gap-2.5">
                    <p className="text-base font-semibold leading-relaxed">
                      {msg.textLt}
                    </p>
                    <button
                      type="button"
                      onClick={() => handlePlayAudio(msg.id, msg.textLt, false)}
                      className="p-1 text-emerald-200 hover:text-white transition shrink-0 cursor-pointer"
                      title="Pronounce phrase"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* 5-Turn Mission Complete Recap Card */}
        {showMissionRecap && userTurnCount >= MISSION_TARGET && (
          <div className="rounded-2xl bg-white border border-emerald-200/90 p-4 shadow-xs animate-in fade-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 tracking-tight">
                    Session mission complete (+25 XP)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {userTurnCount} turns completed • {sessionGrammarTipsCount}{' '}
                    {sessionGrammarTipsCount === 1 ? 'grammar tip' : 'grammar tips'} •{' '}
                    {savedPhrases.length} saved {savedPhrases.length === 1 ? 'phrase' : 'phrases'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionRecap(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Dismiss recap"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <Link
                href="/practice?tab=vocab_drills"
                className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>Practice saved phrases</span>
              </Link>
              <button
                type="button"
                onClick={() => setShowMissionRecap(false)}
                className="inline-flex items-center justify-center min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                Keep chatting
              </button>
            </div>
          </div>
        )}

        {/* Loading indicator */}
        {loading && (
          <div className="flex items-center gap-2 text-slate-500 bg-white border border-slate-200 rounded-2xl p-3 w-fit shadow-2xs">
            <div className="flex gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-bounce"></span>
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-bounce delay-150"></span>
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-bounce delay-300"></span>
            </div>
            <span className="text-xs font-bold text-slate-600">Aistė is typing...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 3. Suggested Response Chips (Quick Replies) */}
      {(() => {
        const isStarter = (lt: string) =>
          ['Kaip sekasi?', 'Papasakok apie Lietuvą 🇱🇹', 'Išmokyk mane naują žodį'].includes(lt);

        let displayedSuggestions: Suggestion[] = [];
        if (messages.length === 1) {
          displayedSuggestions =
            scenario === 'free-chat'
              ? [
                  { lt: 'Kaip sekasi?', en: 'How are you?' },
                  { lt: 'Papasakok apie Lietuvą 🇱🇹', en: 'Tell me about Lithuania' },
                  { lt: 'Išmokyk mane naują žodį', en: 'Teach me a new word' },
                ]
              : suggestions;
        } else {
          // Once conversation begins (message count > 1), hide static starters
          // and populate only with contextual follow-ups generated by the assistant
          displayedSuggestions = suggestions.filter((s) => !isStarter(s.lt));
        }

        return displayedSuggestions.length > 0 && !loading ? (
          <div className="relative shrink-0 bg-slate-50/95 border-t border-slate-100">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 pr-8 py-1.5 scroll-smooth">
              {displayedSuggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSendMessage(s.lt)}
                  title={s.en ? `"${s.en}" (Tap to reply)` : 'Tap to reply'}
                  className="whitespace-nowrap shrink-0 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 hover:text-emerald-900 px-3 py-1.5 rounded-2xl shadow-2xs transition active:scale-95 cursor-pointer text-left flex flex-col leading-tight"
                >
                  <span className="text-xs font-semibold">{s.lt}</span>
                  {s.en && (
                    <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                      {s.en}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {/* Subtle right-edge fade mask */}
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-slate-50/95 to-transparent" />
          </div>
        ) : null;
      })()}

      {/* Listening Status Indicator */}
      {isRecording && (
        <div className="shrink-0 px-4 py-1.5 bg-rose-500 text-white text-xs font-bold flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-white animate-ping" />
            <span>Listening... Speak in Lithuanian</span>
          </div>
          <button
            type="button"
            onClick={toggleSpeechRecognition}
            className="text-white hover:underline text-[10px] uppercase tracking-wider font-black cursor-pointer"
          >
            Stop
          </button>
        </div>
      )}

      {/* 4. Sticky Bottom Interaction Input Bar */}
      <div className="sticky bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-100 pt-2 pb-safe px-3 shrink-0">
        <div className="flex items-center gap-2 bg-slate-100 border border-slate-200/80 rounded-2xl px-2 py-1.5 focus-within:bg-white focus-within:border-emerald-500 transition-all">
          {/* Voice Button */}
          <button
            type="button"
            onClick={toggleSpeechRecognition}
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs active:scale-95 transition cursor-pointer ${
              isRecording
                ? 'bg-rose-500 hover:bg-rose-600 text-white ring-2 ring-rose-300 animate-pulse'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
            title={isRecording ? 'Listening in Lithuanian... Click to stop' : 'Speak in Lithuanian (Microphone)'}
          >
            {isRecording ? <MicOff className="w-4.5 h-4.5" /> : <Mic className="w-4.5 h-4.5" />}
          </button>

          {/* Text Input */}
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={isRecording ? 'Listening... Speak in Lithuanian' : 'Reply in Lithuanian...'}
            className="flex-1 bg-transparent border-0 outline-none text-xs font-medium text-slate-800 placeholder:text-slate-400 min-w-0"
          />

          {/* Send / XP Pill */}
          {inputText.trim() ? (
            <button
              type="button"
              onClick={() => handleSendMessage()}
              disabled={loading}
              className="w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition shadow-xs shrink-0 active:scale-95 cursor-pointer"
              title="Send reply (+5 XP)"
            >
              <Send className="w-4 h-4 ml-0.5" />
            </button>
          ) : (
            <div
              className="px-2.5 py-1 rounded-xl bg-amber-50/80 border border-amber-200/80 text-amber-600 font-bold text-[10px] uppercase tracking-wider shrink-0 select-none flex items-center gap-1"
              title="Send a message to earn +5 XP"
            >
              <Zap className="w-3 h-3 fill-amber-500 text-amber-500" />
              <span>+5 XP</span>
            </div>
          )}
        </div>
      </div>

      {/* Settings Modal Sheet */}
      {isSettingsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border-2 border-slate-100 flex flex-col gap-4 animate-in zoom-in-95">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">Tutor Settings</h3>
                  <p className="text-[11px] text-slate-400 font-medium">Voice, speed & conversation options</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Audio Speed */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Pronunciation Speed:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsSlowSpeed(false)}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    !isSlowSpeed
                      ? 'bg-sky-50 text-sky-700 border-sky-300 shadow-2xs font-black'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>🐰 Normal (1.0x)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSlowSpeed(true)}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    isSlowSpeed
                      ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-2xs font-black'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>🐢 Slow (0.75x)</span>
                </button>
              </div>
            </div>

            {/* Auto-Speak Toggle */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Automatic Voice Responses:
              </label>
              <button
                type="button"
                onClick={() => setAutoSpeak(!autoSpeak)}
                className={`w-full py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                  autoSpeak
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {autoSpeak ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                  {autoSpeak ? 'Auto-speak enabled' : 'Auto-speak muted'}
                </span>
                <span className="text-[11px] font-black">{autoSpeak ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Tutor Memory Quick Access */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Persistent Learner Memory:
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsSettingsModalOpen(false);
                  setIsMemoryModalOpen(true);
                }}
                className="w-full py-2 px-3 rounded-xl border border-violet-200 bg-violet-50 text-violet-800 text-xs font-bold hover:bg-violet-100 transition flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Brain className="w-4 h-4 text-violet-600" />
                  <span>Manage Remembered Facts</span>
                </span>
                <span className="text-[11px] font-black bg-violet-200 px-2 py-0.5 rounded-full">
                  {memory.facts.length}
                </span>
              </button>
            </div>

            {/* Restart Conversation */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  handleRestart();
                  setIsSettingsModalOpen(false);
                }}
                className="flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:text-rose-800 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restart Chat</span>
              </button>

              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(false)}
                className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tutor Memory Drawer / Modal */}
      {isMemoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border-2 border-slate-100 max-h-[85vh] overflow-y-auto flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-violet-100 text-violet-700">
                  <Brain className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Aistės Atmintis • Tutor Memory
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    What Aistė remembers about you across sessions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMemoryModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Learner Name Input */}
            <div className="bg-violet-50/70 border border-violet-200 rounded-2xl p-3 flex flex-col gap-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-violet-800 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" />
                <span>Tavo Vardas • Your Name:</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={editingLearnerName}
                  onChange={(e) => setEditingLearnerName(e.target.value)}
                  placeholder="pvz.: Jonas, Laura, Alex..."
                  className="flex-1 px-3 py-1.5 text-base font-bold border border-violet-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-400"
                />
                <button
                  type="button"
                  onClick={handleSaveLearnerName}
                  className="px-3 py-1.5 text-xs font-bold bg-violet-600 text-white rounded-xl hover:bg-violet-700 transition cursor-pointer"
                >
                  Išsaugoti
                </button>
              </div>
            </div>

            {/* Session Stats */}
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-slate-400 font-bold block text-[10px] uppercase">
                  Pamokų skaičius:
                </span>
                <span className="text-sm font-black text-slate-800">
                  {memory.totalSessions} {memory.totalSessions === 1 ? 'kartas' : 'kartai'}
                </span>
              </div>
              <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-slate-400 font-bold block text-[10px] uppercase">
                  Paskutinis susitikimas:
                </span>
                <span className="text-sm font-black text-slate-800 truncate block">
                  {memory.lastSessionDate || 'Šiandien'}
                </span>
              </div>
            </div>

            {/* Remembered Facts */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Įsiminti faktai apie tave ({memory.facts.length}):
                </span>
              </div>

              {memory.facts.length === 0 ? (
                <div className="p-3 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400 italic">
                  Aistė dar mokosi apie tave! Kalbėkite apie savo pomėgius, darbą ar gyvenimą, ir ji viską įsimins natūraliai.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {memory.facts.map((fact, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium"
                    >
                      <span>• {fact}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFact(idx)}
                        className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                        title="Ištrinti faktą"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Topics */}
            {memory.recentTopics.length > 0 && (
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-slate-700 block mb-1.5">
                  Neseniai aptartos temos:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {memory.recentTopics.map((topic, i) => (
                    <span
                      key={i}
                      className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Clear Memory Button */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={handleResetMemory}
                className="text-xs font-bold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Išvalyti visą atmintį</span>
              </button>

              <button
                type="button"
                onClick={() => setIsMemoryModalOpen(false)}
                className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                Uždaryti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Scenario Builder Modal */}
      {isCustomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-pop">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border-2 border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-rose-100 text-rose-700">
                  <Sliders className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">
                    Sukurti savo temą • Custom Roleplay
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Choose a realistic Lithuanian scenario or enter any custom topic!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mb-4">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Populiarios temos • Popular Scenarios:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESET_CUSTOM_TOPICS.map((preset) => (
                  <button
                    key={preset.topic}
                    type="button"
                    onClick={() => {
                      setCustomTopic(preset.topic);
                      setCustomRole(preset.role);
                    }}
                    className={`flex items-start gap-2.5 p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                      customTopic === preset.topic
                        ? 'border-rose-500 bg-rose-50/70 shadow-2xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span className="text-xl shrink-0 mt-0.5">{preset.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-800 leading-tight">
                        {preset.topic}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium mt-1 leading-snug">
                        {preset.description}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Input Fields */}
            <div className="space-y-3.5 mb-6">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                  Tema ar situacija (Topic / Situation):
                </label>
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="e.g. Buto nuoma, pas gydytoją, restoranas, draugystė..."
                  className="w-full px-4 py-2.5 text-base font-semibold border-2 border-slate-200 rounded-2xl focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                  DI partnerio rolė (AI Role):
                </label>
                <input
                  type="text"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="e.g. Nuomotojas, Gydytojas, Vadovas, Viešbučio registratorius..."
                  className="w-full px-4 py-2.5 text-base font-semibold border-2 border-slate-200 rounded-2xl focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Launch Button */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCustomModalOpen(false)}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-800 rounded-xl cursor-pointer"
              >
                Atšaukti (Cancel)
              </button>

              <button
                type="button"
                onClick={() => handleApplyCustomScenario(customTopic, customRole)}
                disabled={!customTopic.trim()}
                className="flex items-center gap-2 px-5 py-2.5 text-xs font-black uppercase tracking-wider bg-rose-600 hover:bg-rose-700 text-white rounded-2xl shadow-md transition active:translate-y-0.5 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>Pradėti pokalbį • Start Chat</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Slide-over History Drawer */}
      {isHistoryDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            onClick={() => setIsHistoryDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Slide-over Sheet */}
          <aside className="relative w-full max-w-sm sm:max-w-md bg-white h-full shadow-2xl flex flex-col z-50 animate-in slide-in-from-right duration-300">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold shadow-xs">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-800 leading-tight">Chat History</h2>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {sessionsList.length} {sessionsList.length === 1 ? 'chat' : 'chats'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    handleNewChat();
                    setIsHistoryDrawerOpen(false);
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition active:scale-95 cursor-pointer shadow-xs"
                  title="Start new chat"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>+ New Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsHistoryDrawerOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Real-time Search Input Bar */}
            <div className="p-3.5 border-b border-slate-100 bg-white">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Search conversations..."
                  className="w-full pl-9 pr-8 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 focus:outline-none transition shadow-2xs"
                />
                {historySearchQuery && (
                  <button
                    type="button"
                    onClick={() => setHistorySearchQuery('')}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-200"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Chronological Sessions List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredSessions.length === 0 ? (
                <div className="py-14 text-center text-slate-400 px-4">
                  <MessageCircle className="w-10 h-10 mx-auto text-slate-300 mb-2 opacity-60" />
                  <p className="text-xs font-bold text-slate-700">
                    {historySearchQuery ? 'No conversations found' : 'No chat history yet'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 max-w-xs mx-auto">
                    {historySearchQuery
                      ? 'Try searching for another word or phrase.'
                      : 'Start chatting with Aistė — conversations are saved automatically!'}
                  </p>
                </div>
              ) : (
                filteredSessions.map((s) => {
                  const isActive = s.id === activeSessionId;
                  const messageCount = s.messages.length;
                  const lastMsg = s.messages[s.messages.length - 1];
                  return (
                    <div
                      key={s.id}
                      onClick={() => handleSelectSession(s)}
                      className={`group relative p-3 rounded-2xl border transition cursor-pointer flex flex-col gap-1.5 ${
                        isActive
                          ? 'bg-sky-50/70 border-sky-300 ring-1 ring-sky-300/60 shadow-xs'
                          : 'bg-white hover:bg-slate-50 border-slate-200/90 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3
                            className={`text-xs font-black truncate ${
                              isActive ? 'text-sky-950' : 'text-slate-800'
                            }`}
                          >
                            {s.title || 'New Conversation'}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-slate-400 font-semibold">
                            {formatSessionDate(s.updatedAt || s.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSession(e, s.id)}
                            className="p-1 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 transition active:scale-95"
                            title="Delete conversation"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {lastMsg && (
                        <p className="text-[11px] text-slate-500 line-clamp-1 italic">
                          {lastMsg.sender === 'user' ? 'You: ' : 'Aistė: '}
                          {lastMsg.text}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium pt-0.5">
                        <span className="flex items-center gap-1">
                          <MessageCircle className="w-3 h-3 text-slate-400" />
                          <span>
                            {messageCount} {messageCount === 1 ? 'message' : 'messages'}
                          </span>
                        </span>
                        {isActive && (
                          <span className="text-sky-700 font-bold bg-sky-100 px-2 py-0.5 rounded-full text-[9px]">
                            Active
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* 5. Live Voice Call Modal (Aistė • Gemini 3.8 Live) */}
      <AisteLiveCallModal
        isOpen={isLiveCallOpen}
        onClose={() => setIsLiveCallOpen(false)}
        scenario={scenario}
        scenarioTitle={
          scenario === 'custom'
            ? customTopic
            : currentScenario.title.replace(/^✨\s*/, '')
        }
        customTopic={customTopic}
        customRole={customRole}
        learnerMemory={formatTutorMemoryPrompt(memory)}
        completedModuleIds={completedModuleIds}
        onTurnCommitted={handleLiveTurnCommitted}
        onExamScoreSubmitted={handleExamScoreSubmitted}
      />
    </div>
  );
}
