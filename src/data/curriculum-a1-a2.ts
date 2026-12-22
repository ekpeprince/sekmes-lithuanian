export type CefrLevel = 'A1' | 'A2';

export type NodeType = 'vocab' | 'grammar' | 'comprehension' | 'production' | 'checkpoint';

export type NsaExerciseType =
  | 'audio_match'
  | 'typing'
  | 'case_match'
  | 'fill_blank'
  | 'sentence_builder'
  | 'reading'
  | 'listening'
  | 'writing';

export interface NsaReadingCard {
  kind: 'sign' | 'hours' | 'ad' | 'email' | 'notice';
  header: string;
  subHeader?: string;
  bodyLines: string[];
  footer?: string;
}

export interface NsaWritingPrompt {
  title: string;
  titleEn?: string;
  instructions: string;
  instructionsEn?: string;
  bulletPoints: string[];
  bulletPointsEn?: string[];
  starterTemplateLt?: string;
  starterTemplateEn?: string;
  minWords: number;
  maxWords: number;
}

export interface NsaExercise {
  id: string;
  type: NsaExerciseType;
  promptLt: string;
  promptEn: string;
  audioTextLt?: string; // Used for audio_match and listening (max 2 plays in listening)
  audioTranscriptEn?: string;
  maxAudioPlays?: number; // 2 for official NŠA listening tasks
  sentenceWithBlank?: string;
  sentenceTranslationEn?: string;
  wordBank?: string[]; // Used for sentence_builder
  readingCard?: NsaReadingCard;
  writingPrompt?: NsaWritingPrompt;
  options?: string[];
  correctAnswer: string;
  acceptedAnswers?: string[];
  strictDiacritics?: boolean;
  grammarTopic: string;
  hint?: string;
  explanation: string;
  explanationEn?: string;
}

export interface CurriculumNode {
  id: string; // e.g. "mod-01-vocab"
  moduleId: string;
  nodeType: NodeType;
  order: number; // 1..5
  titleLt: string;
  titleEn: string;
  subtitle: string;
  xpReward: number;
  passThreshold: number; // 70 for practice nodes, 80 for checkpoints (85 for mod-06 & mod-12)
  hideHints?: boolean; // true for Node 5 Boss Exam
  timedMinutes?: number;
  exercises: NsaExercise[];
}

export interface NsaModule {
  id: string;
  order: number;
  cefr: CefrLevel;
  phaseLabel: string;
  titleLt: string;
  titleEn: string;
  subtitle: string;
  grammarFocus: string[];
  passThreshold: number; // 80 for standard units, 85 for mod-06 & mod-12
  isCheckpoint?: boolean;
  timedMinutes?: number;
  estimatedMinutes: number;
  xpReward: number;
  nodes: CurriculumNode[];
  /** Flattened exercises for compatibility */
  exercises: NsaExercise[];
}

export interface ModuleProgressRecord {
  moduleId: string;
  cefr: CefrLevel;
  completedNodes: string[];
  nodeBestScores: Record<string, number>;
  checkpointPassed: boolean;
  checkpointBestScore: number;
  unlocked: boolean;
  bestScore: number;
  lastScore: number;
  passed: boolean;
  attempts: number;
  updatedAt?: string;
}

export const LITHUANIAN_DIACRITICS = ['ą', 'č', 'ę', 'ė', 'į', 'š', 'ų', 'ū', 'ž'] as const;

export function stripLithuanianDiacritics(text: string): string {
  const map: Record<string, string> = {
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
  return text
    .toLowerCase()
    .replace(/[ąčęėįšųūž]/g, (ch) => map[ch] || ch);
}

function normalizeAnswer(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?]+$/g, '')
    .toLowerCase();
}

export function evaluateExerciseAnswer(
  userInput: string,
  exercise: NsaExercise
): { isCorrect: boolean; diacriticMismatch: boolean } {
  const normalizedUser = normalizeAnswer(userInput);
  if (!normalizedUser) {
    return { isCorrect: false, diacriticMismatch: false };
  }

  const targets = [exercise.correctAnswer, ...(exercise.acceptedAnswers || [])].map(normalizeAnswer);

  if (targets.includes(normalizedUser)) {
    return { isCorrect: true, diacriticMismatch: false };
  }

  if (exercise.strictDiacritics) {
    const strippedUser = stripLithuanianDiacritics(normalizedUser);
    const matchesWithoutDiacritics = targets.some(
      (t) => stripLithuanianDiacritics(t) === strippedUser
    );
    if (matchesWithoutDiacritics) {
      return { isCorrect: false, diacriticMismatch: true };
    }
  }

  return { isCorrect: false, diacriticMismatch: false };
}

// =========================================================================
// COMPACT UNIT BLUEPRINTS -> EXPANDED INTO 60 FULL NŠA NODES (12 UNITS x 5)
// =========================================================================
interface UnitBlueprint {
  id: string;
  order: number;
  cefr: CefrLevel;
  phaseLabel: string;
  titleLt: string;
  titleEn: string;
  subtitle: string;
  grammarFocus: string[];
  passThreshold: number;
  isCheckpoint?: boolean;
  timedMinutes?: number;
  xpReward: number;
  vocabPairs: Array<{ lt: string; en: string; hint?: string }>;
  grammarDrills: Array<{
    sentence: string;
    sentenceEn?: string;
    options: string[];
    correct: string;
    topic: string;
    explanation: string;
  }>;
  sentenceBuilders: Array<{
    promptEn: string;
    words: string[];
    correct: string;
    topic: string;
    explanation: string;
  }>;
  readingCards: Array<{
    card: NsaReadingCard;
    questionLt: string;
    questionEn: string;
    options: string[];
    correct: string;
    topic: string;
    explanation: string;
  }>;
  listeningItems: Array<{
    audioTextLt: string;
    audioTranscriptEn?: string;
    questionLt: string;
    questionEn: string;
    options: string[];
    correct: string;
    topic: string;
    explanation: string;
    explanationEn?: string;
  }>;
  writingPrompt: NsaWritingPrompt;
}

function buildUnitFromBlueprint(bp: UnitBlueprint): NsaModule {
  // NODE 1: VOCAB (6 tasks: 2 audio_match + 2 case_match vocab + 2 diacritic-sensitive typing)
  const v = bp.vocabPairs;
  const vocabExercises: NsaExercise[] = [
    {
      id: `${bp.id}-v1`,
      type: 'audio_match',
      promptLt: 'Paklausykite ir pasirinkite teisingą vertimą.',
      promptEn: 'Listen to the Lithuanian phrase and select its meaning.',
      audioTextLt: v[0].lt,
      options: [v[0].en, v[1].en, v[2].en, v[3].en],
      correctAnswer: v[0].en,
      grammarTopic: 'Žodynas ir tarimas • Listen & Translate',
      explanation: `„${v[0].lt}“ means „${v[0].en}“.`,
    },
    {
      id: `${bp.id}-v2`,
      type: 'audio_match',
      promptLt: 'Paklausykite ir atpažinkite lietuvišką frazę.',
      promptEn: 'Listen to the audio and select the matching Lithuanian phrase.',
      audioTextLt: v[1].lt,
      options: [v[1].lt, v[0].lt, v[2].lt, v[4].lt],
      correctAnswer: v[1].lt,
      grammarTopic: 'Tarimo atpažinimas • Listen & Match',
      explanation: `You heard „${v[1].lt}“ — "${v[1].en}".`,
    },
    {
      id: `${bp.id}-v3`,
      type: 'case_match',
      promptLt: `Ką lietuviškai reiškia „${v[2].en}“?`,
      promptEn: `How do you say "${v[2].en}" in Lithuanian?`,
      options: [v[2].lt, v[3].lt, v[4].lt, v[5].lt],
      correctAnswer: v[2].lt,
      grammarTopic: 'Žodyno poravimas • Choose Lithuanian',
      explanation: `"${v[2].en}" in Lithuanian is „${v[2].lt}“.`,
    },
    {
      id: `${bp.id}-v4`,
      type: 'case_match',
      promptLt: `Pasirinkite teisingą vertimą: „${v[3].lt}“.`,
      promptEn: `What does "${v[3].lt}" mean in English?`,
      options: [v[3].en, v[2].en, v[4].en, v[5].en],
      correctAnswer: v[3].en,
      grammarTopic: 'Žodynas • Choose English',
      explanation: `„${v[3].lt}“ means "${v[3].en}".`,
    },
    {
      id: `${bp.id}-v5`,
      type: 'typing',
      promptLt: `Parašykite lietuviškai su visais diakritikais: „${v[4].en}“.`,
      promptEn: `Type in standard Lithuanian with full diacritics: "${v[4].en}".`,
      correctAnswer: v[4].lt,
      strictDiacritics: true,
      hint: v[4].hint || 'Use Lithuanian diacritics: ą, č, ę, ė, į, š, ų, ū, ž.',
      grammarTopic: 'Rašyba • Type with Diacritics',
      explanation: `Correct standard Lithuanian spelling: „${v[4].lt}“.`,
    },
    {
      id: `${bp.id}-v6`,
      type: 'typing',
      promptLt: `Parašykite lietuviškai su visais diakritikais: „${v[5].en}“.`,
      promptEn: `Type in standard Lithuanian with full diacritics: "${v[5].en}".`,
      correctAnswer: v[5].lt,
      strictDiacritics: true,
      hint: v[5].hint || 'Use the Lithuanian character bar below for diacritics.',
      grammarTopic: 'Rašyba • Type with Diacritics',
      explanation: `Correct standard Lithuanian spelling: „${v[5].lt}“.`,
    },
  ];

  // NODE 2: GRAMMAR (6 tasks: 4 fill_blank + 2 sentence_builder)
  const grammarExercises: NsaExercise[] = [
    ...bp.grammarDrills.slice(0, 4).map((g, i) => ({
      id: `${bp.id}-g${i + 1}`,
      type: 'fill_blank' as const,
      promptLt: 'Įrašykite gramatiškai teisingą formą.',
      promptEn: 'Choose the grammatically accurate standard Lithuanian form.',
      sentenceWithBlank: g.sentence,
      sentenceTranslationEn: g.sentenceEn,
      options: g.options,
      correctAnswer: g.correct,
      grammarTopic: g.topic,
      explanation: g.explanation,
    })),
    ...bp.sentenceBuilders.slice(0, 2).map((sb, i) => ({
      id: `${bp.id}-sb${i + 1}`,
      type: 'sentence_builder' as const,
      promptLt: 'Sudėliokite teisingą lietuvišką sakinį iš žodžių.',
      promptEn: `Build the Lithuanian sentence: "${sb.promptEn}"`,
      wordBank: sb.words,
      correctAnswer: sb.correct,
      strictDiacritics: true,
      grammarTopic: sb.topic,
      explanation: sb.explanation,
    })),
  ];

  // NODE 3: COMPREHENSION (2 NŠA Reading cards + 2 Listening with max 2 plays)
  const comprehensionExercises: NsaExercise[] = [
    ...bp.readingCards.slice(0, 2).map((r, i) => ({
      id: `${bp.id}-r${i + 1}`,
      type: 'reading' as const,
      promptLt: r.questionLt,
      promptEn: r.questionEn,
      readingCard: r.card,
      options: r.options,
      correctAnswer: r.correct,
      grammarTopic: r.topic,
      explanation: r.explanation,
    })),
    ...bp.listeningItems.slice(0, 2).map((l, i) => ({
      id: `${bp.id}-l${i + 1}`,
      type: 'listening' as const,
      promptLt: l.questionLt,
      promptEn: l.questionEn,
      audioTextLt: l.audioTextLt,
      audioTranscriptEn: l.audioTranscriptEn,
      maxAudioPlays: 2,
      options: l.options,
      correctAnswer: l.correct,
      grammarTopic: l.topic,
      explanation: l.explanation,
      explanationEn: l.explanationEn,
    })),
  ];

  // NODE 4: PRODUCTION (Interactive NŠA Writing task with live RAG rubric grader)
  const productionExercises: NsaExercise[] = [
    {
      id: `${bp.id}-p1`,
      type: 'writing',
      promptLt: bp.writingPrompt.title,
      promptEn:
        bp.writingPrompt.titleEn ||
        bp.writingPrompt.instructionsEn ||
        bp.writingPrompt.instructions,
      writingPrompt: bp.writingPrompt,
      correctAnswer: '',
      grammarTopic: `${bp.cefr} NŠA Writing • Rašymo užduotis`,
      explanation:
        'Graded against official NŠA criteria for task completion, structure, grammar, and Lithuanian diacritics. (Vertinama pagal oficialius NŠA kriterijus.)',
    },
  ];

  // NODE 5: CHECKPOINT BOSS EXAM (10 mixed-skill questions, NO hints)
  const checkpointExercises: NsaExercise[] = [
    // 2 vocab recognition
    { ...vocabExercises[0], id: `${bp.id}-c1`, hint: undefined },
    { ...vocabExercises[2], id: `${bp.id}-c2`, hint: undefined },
    // 2 diacritic typing
    { ...vocabExercises[4], id: `${bp.id}-c3`, hint: undefined },
    { ...vocabExercises[5], id: `${bp.id}-c4`, hint: undefined },
    // 3 grammar drills
    { ...grammarExercises[0], id: `${bp.id}-c5`, hint: undefined },
    { ...grammarExercises[1], id: `${bp.id}-c6`, hint: undefined },
    { ...grammarExercises[2], id: `${bp.id}-c7`, hint: undefined },
    // 1 sentence builder
    { ...grammarExercises[4], id: `${bp.id}-c8`, hint: undefined },
    // 1 NŠA reading card
    { ...comprehensionExercises[0], id: `${bp.id}-c9`, hint: undefined },
    // 1 NŠA 2-play listening task
    { ...comprehensionExercises[2], id: `${bp.id}-c10`, hint: undefined },
  ];

  const nodes: CurriculumNode[] = [
    {
      id: `${bp.id}-vocab`,
      moduleId: bp.id,
      nodeType: 'vocab',
      order: 1,
      titleLt: 'Žodynas ir tarimas',
      titleEn: 'Vocabulary & Pronunciation',
      subtitle: 'Audio recognition, matching & diacritic typing (6 tasks)',
      xpReward: 25,
      passThreshold: 70,
      exercises: vocabExercises,
    },
    {
      id: `${bp.id}-grammar`,
      moduleId: bp.id,
      nodeType: 'grammar',
      order: 2,
      titleLt: 'Gramatika ir linksniai',
      titleEn: 'Grammar & Sentence Lab',
      subtitle: 'Fill-in-the-blank & sentence builder with RAG tips (6 tasks)',
      xpReward: 30,
      passThreshold: 70,
      exercises: grammarExercises,
    },
    {
      id: `${bp.id}-comprehension`,
      moduleId: bp.id,
      nodeType: 'comprehension',
      order: 3,
      titleLt: 'Skaitymas ir klausymas',
      titleEn: 'NŠA Reading & Listening',
      subtitle: '2 Reading cards + 2 Listening drills (max 2 plays)',
      xpReward: 30,
      passThreshold: 70,
      exercises: comprehensionExercises,
    },
    {
      id: `${bp.id}-production`,
      moduleId: bp.id,
      nodeType: 'production',
      order: 4,
      titleLt: 'Rašymo praktika',
      titleEn: 'Writing & Form Production',
      subtitle: `${bp.writingPrompt.minWords}–${bp.writingPrompt.maxWords} words with NŠA rubric grading`,
      xpReward: 35,
      passThreshold: 60,
      exercises: productionExercises,
    },
    {
      id: `${bp.id}-checkpoint`,
      moduleId: bp.id,
      nodeType: 'checkpoint',
      order: 5,
      titleLt: bp.isCheckpoint ? 'Lygio egzamino patikra' : 'Skyriaus patikra',
      titleEn: bp.isCheckpoint ? `${bp.cefr} Boss Simulation` : 'Unit Boss Exam',
      subtitle: `10 mixed-skill questions • No hints • Pass >= ${bp.passThreshold}%`,
      xpReward: bp.xpReward,
      passThreshold: bp.passThreshold,
      hideHints: true,
      timedMinutes: bp.timedMinutes,
      exercises: checkpointExercises,
    },
  ];

  return {
    id: bp.id,
    order: bp.order,
    cefr: bp.cefr,
    phaseLabel: bp.phaseLabel,
    titleLt: bp.titleLt,
    titleEn: bp.titleEn,
    subtitle: bp.subtitle,
    grammarFocus: bp.grammarFocus,
    passThreshold: bp.passThreshold,
    isCheckpoint: bp.isCheckpoint,
    timedMinutes: bp.timedMinutes,
    estimatedMinutes: 25,
    xpReward: bp.xpReward,
    nodes,
    exercises: checkpointExercises,
  };
}

const UNIT_BLUEPRINTS: UnitBlueprint[] = [
  // =========================================================================
  // PHASE 1 — A1 (UNITS 1–6)
  // =========================================================================
  {
    id: 'mod-01',
    order: 1,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė kategorija',
    titleLt: 'Pradžia ir pažintis',
    titleEn: 'First Steps & Introductions',
    subtitle: 'Alphabet, diacritics, tu/jūs, verb būti, Vardininkas',
    grammarFocus: ['Diakritikai (ą, č, ę, ė, į, š, ų, ū, ž)', 'Tu / Jūs', 'Veiksmažodis būti', 'Vardininkas'],
    passThreshold: 80,
    xpReward: 60,
    vocabPairs: [
      { lt: 'Laba diena', en: 'Good afternoon (formal)' },
      { lt: 'Kuo jūs vardu?', en: 'What is your name? (formal)' },
      { lt: 'Malonu susipažinti', en: 'Nice to meet you' },
      { lt: 'Viso gero', en: 'Goodbye (formal)' },
      { lt: 'Ačiū labai', en: 'Thank you very much', hint: 'Naudokite raides č ir ū. (Use the letters č and ū.)' },
      { lt: 'Aš esu iš Lietuvos', en: 'I am from Lithuania', hint: 'Nepamirškite raidės š žodžiuose „aš“ ir „iš“. (Don’t forget the letter š in „aš“ and „iš“.)' },
    ],
    grammarDrills: [
      {
        sentence: 'Laba diena! Aš ___ iš Lietuvos, o jūs?',
        sentenceEn: 'Good afternoon! I am from Lithuania, and you?',
        options: ['esu', 'esi', 'yra', 'esame'],
        correct: 'esu',
        topic: 'Veiksmažodis būti (aš esu)',
        explanation: 'Su įvardžiu „aš“ visada vartojama forma „esu“.',
      },
      {
        sentence: 'Kur ___ jūsų pasas ir registracijos numeris?',
        sentenceEn: 'Where are your passport and registration number?',
        options: ['yra', 'esu', 'esi', 'esate'],
        correct: 'yra',
        topic: 'Veiksmažodis būti (3 asmuo yra)',
        explanation: 'Trečiajam asmeniui (jis, ji, jie, daiktai) visada tinka „yra“.',
      },
      {
        sentence: 'Sveiki! Ar jūs ___ lietuvių kalbos mokytoja?',
        sentenceEn: 'Hello! Are you a Lithuanian language teacher?',
        options: ['esate', 'esi', 'esame', 'esu'],
        correct: 'esate',
        topic: 'Mandagumo forma (jūs esate)',
        explanation: 'Mandagiai kreipiantis „jūs“, vartojame „esate“.',
      },
      {
        sentence: 'Mes ___ studentai Vilniaus universitete.',
        sentenceEn: 'We are students at Vilnius University.',
        options: ['esame', 'esate', 'esu', 'yra'],
        correct: 'esame',
        topic: 'Veiksmažodis būti (mes esame)',
        explanation: 'Su daugiskaitos įvardžiu „mes“ vartojama forma „esame“.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'Hello, my name is Jonas',
        words: ['Labas,', 'mano', 'vardas', 'yra', 'Jonas'],
        correct: 'Labas, mano vardas yra Jonas',
        topic: 'Prisistatymas ir Vardininkas',
        explanation: 'Standartinė prisistatymo tvarka: „Labas, mano vardas yra Jonas“.',
      },
      {
        promptEn: 'Good day, nice to meet you',
        words: ['Laba', 'diena,', 'malonu', 'susipažinti'],
        correct: 'Laba diena, malonu susipažinti',
        topic: 'Mandagus pasisveikinimas',
        explanation: 'Oficialus pasisveikinimas: „Laba diena, malonu susipažinti“.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'VILNIAUS KALBŲ CENTRAS',
          subHeader: 'Registratūra • 1 aukštas',
          bodyLines: [
            'Vardas, pavardė: Aistė Kazlauskienė',
            'Pareigos: Lietuvių kalbos mokytoja',
            'Kabinetas: Nr. 14',
          ],
          footer: 'Sveiki atvykę!',
        },
        questionLt: 'Kas yra Aistė Kazlauskienė?',
        questionEn: 'What is Aistė Kazlauskienė’s profession?',
        options: ['Lietuvių kalbos mokytoja', 'Gydytoja', 'Studentė', 'Vairuotoja'],
        correct: 'Lietuvių kalbos mokytoja',
        topic: 'Vardininkas ir profesijos',
        explanation: 'Kortelėje aiškiai nurodyta: „Pareigos: Lietuvių kalbos mokytoja“.',
      },
      {
        card: {
          kind: 'sign',
          header: 'INFORMACIJOS CENTRAS',
          subHeader: 'Gedimino pr. 12, Vilnius',
          bodyLines: [
            'Konsultacijos lietuvių ir anglų kalbomis.',
            'Lankytojų priėmimas: 09:00–17:00.',
          ],
        },
        questionLt: 'Kokiomis kalbomis vyksta konsultacijos?',
        questionEn: 'In which languages are consultations provided?',
        options: [
          'Lietuvių ir anglų kalbomis',
          'Tik vokiečių kalba',
          'Tik prancūzų kalba',
          'Konsultacijų nėra',
        ],
        correct: 'Lietuvių ir anglų kalbomis',
        topic: 'Viešųjų užrašų skaitymas',
        explanation: 'Užraše parašyta: „Konsultacijos lietuvių ir anglų kalbomis“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena! Mano vardas Tomas. Aš esu programuotojas ir gyvenu Kaune.',
        audioTranscriptEn: 'Good afternoon! My name is Tomas. I am a programmer and I live in Kaunas.',
        questionLt: 'Kuo dirba Tomas?',
        questionEn: 'What is Tomas’s job?',
        options: ['Programuotojas', 'Mokytojas', 'Gydytojas', 'Virėjas'],
        correct: 'Programuotojas',
        topic: 'Prisistatymo klausymas (A1)',
        explanation: 'Tomas prisistatė: „Aš esu programuotojas“.',
        explanationEn: 'Tomas introduces himself with „Aš esu programuotojas“ ("I am a programmer").',
      },
      {
        audioTextLt: 'Sveiki! Aš esu Elena iš Ispanijos. Dabar mokausi lietuvių kalbos Vilniuje.',
        audioTranscriptEn: 'Hello! I am Elena from Spain. Right now I am learning Lithuanian in Vilnius.',
        questionLt: 'Iš kurios šalies yra Elena?',
        questionEn: 'Which country is Elena from?',
        options: ['Iš Ispanijos', 'Iš Italijos', 'Iš Lenkijos', 'Iš Vokietijos'],
        correct: 'Iš Ispanijos',
        topic: 'Kilmė (iš + Kilmininkas)',
        explanation: 'Elena pasakė: „Aš esu Elena iš Ispanijos“.',
        explanationEn: 'Elena says „Aš esu Elena iš Ispanijos“ ("I am Elena from Spain"). „Iš“ + Genitive (Kilmininkas) expresses origin.',
      },
    ],
    writingPrompt: {
      title: 'Trumpos anketos ir prisistatymo žinutė (A1)',
      titleEn: 'Short Self-Introduction Message (A1)',
      instructions: 'Parašykite trumpą prisistatymą naujai lietuvių kalbos grupei (10–30 žodžių).',
      instructionsEn: 'Write a short introduction to your new Lithuanian class group (10–30 words).',
      bulletPoints: [
        'Pasisveikinkite (Labas / Laba diena).',
        'Parašykite savo vardą ir iš kur esate.',
        'Nurodykite, kur gyvenate ir kuo dirbate arba ką studijuojate.',
      ],
      bulletPointsEn: [
        'Say hello (Labas / Laba diena).',
        'Write your name and where you are from.',
        'Say where you live and what you do for work or study.',
      ],
      starterTemplateLt: 'Laba diena! Mano vardas yra [...]. Aš esu iš [...]. Dabar gyvenu Kaune ir studijuoju / dirbu [...].',
      starterTemplateEn: 'Good afternoon! My name is [...]. I am from [...]. Now I live in Kaunas and I study / work as [...].',
      minWords: 10,
      maxWords: 30,
    },
  },

  {
    id: 'mod-02',
    order: 2,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė kategorija',
    titleLt: 'Skaičiai, laikas ir rutina',
    titleEn: 'Numbers, Time & Daily Routine',
    subtitle: 'Numbers 0–1000, prices, telling time, Esamasis laikas, negation',
    grammarFocus: ['Skaičiai 0–1000', 'Darbo laikas', 'Esamasis laikas', 'Neiginys ne-'],
    passThreshold: 80,
    xpReward: 60,
    vocabPairs: [
      { lt: 'Kiek dabar valandų?', en: 'What time is it now?' },
      { lt: 'Kiek tai kainuoja?', en: 'How much does it cost?' },
      { lt: 'Pietų pertrauka', en: 'Lunch break' },
      { lt: 'Šeštadienis ir sekmadienis', en: 'Saturday and Sunday' },
      { lt: 'Aš dirbu kasdien', en: 'I work every day', hint: '„Aš“ su š, „dirbu“ esamasis laikas.' },
      { lt: 'Šiandien aš nedirbu', en: 'Today I do not work', hint: 'Neiginys „ne-“ rašomas kartu: „nedirbu“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Sekmadieniais aš ___ biure, nes ilsėjuosi namuose.',
        sentenceEn: 'On Sundays I do not work at the office, because I rest at home.',
        options: ['nedirbu', 'ne dirbu', 'nedirba', 'nedirbame'],
        correct: 'nedirbu',
        topic: 'Neiginys ne- su veiksmažodžiais',
        explanation: 'Neiginys „ne-“ su veiksmažodžiais visada rašomas kartu: „nedirbu“.',
      },
      {
        sentence: 'Kiekvieną rytą mes ___ kavą septintą valandą.',
        sentenceEn: 'Every morning we drink coffee at seven o’clock.',
        options: ['geriame', 'geriu', 'geria', 'geriate'],
        correct: 'geriame',
        topic: 'Esamasis laikas (mes -iame)',
        explanation: 'Su „mes“ veiksmažodis „gerti“ tampa „geriame“.',
      },
      {
        sentence: 'Kiek ___ šis autobuso bilietas?',
        sentenceEn: 'How much does this bus ticket cost?',
        options: ['kainuoja', 'kainuoju', 'kainuojame', 'kainuoti'],
        correct: 'kainuoja',
        topic: 'Esamasis laikas (3 asmuo kainuoja)',
        explanation: 'Trečiasis asmuo: bilietas kainuoja.',
      },
      {
        sentence: 'Vakare mano draugas ___ lietuvišką knygą.',
        sentenceEn: 'In the evening my friend reads a Lithuanian book.',
        options: ['skaito', 'skaitau', 'skaitai', 'skaitome'],
        correct: 'skaito',
        topic: '3 asmenuotė (-o: skaito)',
        explanation: 'Veiksmažodis „skaityti“ 3-iajame asmenyje: jis/ji skaito.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I work from nine to five',
        words: ['Aš', 'dirbu', 'nuo', 'devynių', 'iki', 'penkių'],
        correct: 'Aš dirbu nuo devynių iki penkių',
        topic: 'Laiko intervalas (nuo... iki...)',
        explanation: '„Nuo devynių iki penkių“ — standartinė darbo laiko konstrukcija.',
      },
      {
        promptEn: 'The shop is closed on Sunday',
        words: ['Sekmadienį', 'parduotuvė', 'nedirba'],
        correct: 'Sekmadienį parduotuvė nedirba',
        topic: 'Neiginys ir savaitės dienos',
        explanation: '„Sekmadienį parduotuvė nedirba“ — neiginys rašomas kartu.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'hours',
          header: 'MIESTO BIBLIOTEKA',
          subHeader: 'Darbo laikas',
          bodyLines: [
            'I–V: 09:00–19:00',
            'VI (Šeštadienis): 10:00–16:00',
            'VII (Sekmadienis): Nedirbame',
          ],
          footer: 'Pietų pertrauka: 13:00–13:30',
        },
        questionLt: 'Kurią valandą biblioteka užsidaro šeštadienį?',
        questionEn: 'When does the library close on Saturday?',
        options: ['16:00', '19:00', '10:00', 'Šeštadienį nedirba'],
        correct: '16:00',
        topic: 'Darbo laiko lentelė',
        explanation: 'VI (šeštadienį) darbo laikas yra 10:00–16:00.',
      },
      {
        card: {
          kind: 'notice',
          header: 'SPORTO KLUBAS „ENERGIJA“',
          subHeader: 'Kainoraštis',
          bodyLines: [
            'Vienkartinis apsilankymas: 12 €',
            'Mėnesio narystė: 39 €',
            'Studentams nuolaida 20 %.',
          ],
        },
        questionLt: 'Kiek kainuoja mėnesio narystė be nuolaidos?',
        questionEn: 'How much is a monthly membership without discount?',
        options: ['39 €', '12 €', '20 €', '51 €'],
        correct: '39 €',
        topic: 'Skaičiai ir kainos',
        explanation: 'Kainoraštyje nurodyta: „Mėnesio narystė: 39 €“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena! Vaistinė šiandien dirba iki aštuonioliktos valandos.',
        audioTranscriptEn: 'Good afternoon! The pharmacy is open today until six o’clock (18:00).',
        questionLt: 'Iki kelintos valandos šiandien dirba vaistinė?',
        questionEn: 'Until what time is the pharmacy open today?',
        options: ['Iki 18:00', 'Iki 16:00', 'Iki 20:00', 'Iki 08:00'],
        correct: 'Iki 18:00',
        topic: 'Valandų klausymas',
        explanation: 'Aštuoniolikta valanda = 18:00.',
        explanationEn: '„Iki aštuonioliktos valandos“ means "until the 18th hour" (18:00).',
      },
      {
        audioTextLt: 'Jūsų pirkiniai kainuoja dvidešimt penkis eurus ir penkiasdešimt centų.',
        audioTranscriptEn: 'Your groceries cost twenty-five euros and fifty cents.',
        questionLt: 'Kiek kainuoja pirkiniai?',
        questionEn: 'How much do the groceries cost?',
        options: ['25,50 €', '52,50 €', '15,50 €', '25,05 €'],
        correct: '25,50 €',
        topic: 'Kainų supratimas',
        explanation: 'Dvidešimt penki eurai ir penkiasdešimt centų = 25,50 €.',
        explanationEn: '„Dvidešimt penkis eurus“ (25 euros) + „penkiasdešimt centų“ (50 cents) equals 25,50 €.',
      },
    ],
    writingPrompt: {
      title: 'Mano darbo diena (A1)',
      titleEn: 'My Workday (A1)',
      instructions: 'Parašykite trumpą žinutę draugui apie savo įprastą dieną (12–30 žodžių).',
      instructionsEn: 'Write a short message to a friend about your typical day (12–30 words).',
      bulletPoints: [
        'Kelintą valandą pradedate darbą arba paskaitas.',
        'Ką veikiate po pietų arba vakare.',
        'Ką darote savaitgalį, kai nedirbate.',
      ],
      bulletPointsEn: [
        'Say what time you start work or lectures.',
        'Mention what you do in the afternoon or evening.',
        'Say what you do on the weekend when you are not working.',
      ],
      starterTemplateLt: 'Labas! Aš pradedu darbą / paskaitas [...] valandą. Vakare aš [...]. Savaitgalį aš [...].',
      starterTemplateEn: 'Hi! I start work / lectures at [...] o’clock. In the evening I [...]. On the weekend I [...].',
      minWords: 12,
      maxWords: 30,
    },
  },

  {
    id: 'mod-03',
    order: 3,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė kategorija',
    titleLt: 'Šeima ir būstas',
    titleEn: 'Family & Home',
    subtitle: 'Family, housing, Kilmininkas (possession/negation), Vietininkas',
    grammarFocus: ['Kilmininkas (ko?)', 'Neturiu + Kilmininkas', 'Vietininkas (kur?)'],
    passThreshold: 80,
    xpReward: 60,
    vocabPairs: [
      { lt: 'Mano šeima', en: 'My family' },
      { lt: 'Dviejų kambarių butas', en: 'Two-room apartment' },
      { lt: 'Šviesi virtuvė', en: 'Bright kitchen' },
      { lt: 'Trečiame aukšte', en: 'On the third floor' },
      { lt: 'Aš neturiu brolio', en: 'I do not have a brother', hint: 'Po „neturiu“ eina Kilmininkas: „brolio“.' },
      { lt: 'Mano šeima gyvena Kaune', en: 'My family lives in Kaunas', hint: '„Šeima“ su š, „Kaunas“ -> „Kaune“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Aš turiu seserį, bet neturiu ___.',
        sentenceEn: 'I have a sister, but I do not have a brother.',
        options: ['brolio', 'brolis', 'brolį', 'broliui'],
        correct: 'brolio',
        topic: 'Kilmininkas po neiginio (neturiu + ko?)',
        explanation: 'Po neiginio „neturiu“ visada vartojamas Kilmininkas: brolis -> brolio.',
      },
      {
        sentence: 'Mes gyvename ___ jau trejus metus.',
        sentenceEn: 'We have been living in Vilnius for three years already.',
        options: ['Vilniuje', 'Vilniaus', 'Vilnių', 'Vilnius'],
        correct: 'Vilniuje',
        topic: 'Vietininkas (Vilnius -> Vilniuje)',
        explanation: 'Daiktavardžiai su „-ius“ Vietininke gauna „-uje“: Vilniuje.',
      },
      {
        sentence: 'Šiame bute nėra ___, bet yra didelis balkonas.',
        sentenceEn: 'There is no elevator in this apartment, but there is a large balcony.',
        options: ['lifto', 'liftas', 'liftą', 'lifte'],
        correct: 'lifto',
        topic: 'Kilmininkas po „nėra“',
        explanation: 'Po „nėra“ visada vartojamas Kilmininkas (ko?): liftas -> lifto.',
      },
      {
        sentence: 'Mūsų naujas butas yra ramioje ___.',
        sentenceEn: 'Our new apartment is on a quiet street.',
        options: ['gatvėje', 'gatvė', 'gatvės', 'gatvę'],
        correct: 'gatvėje',
        topic: 'Vietininkas (-ė -> -ėje)',
        explanation: 'Moteriškos giminės „-ė“ Vietininke tampa „-ėje“: gatvė -> gatvėje.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'My sister lives in Klaipėda',
        words: ['Mano', 'sesuo', 'gyvena', 'Klaipėdoje'],
        correct: 'Mano sesuo gyvena Klaipėdoje',
        topic: 'Vietininkas (-a -> -oje)',
        explanation: 'Klaipėda -> Klaipėdoje (Vietininkas, kur?).',
      },
      {
        promptEn: 'We do not have a car',
        words: ['Mes', 'neturime', 'automobilio'],
        correct: 'Mes neturime automobilio',
        topic: 'Kilmininkas po neiginio',
        explanation: 'Po „neturime“ vartojamas Kilmininkas: automobilis -> automobilio.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'ad',
          header: 'NUOMOJAMAS 2 KAMBARIŲ BUTAS',
          subHeader: 'Antakalnis, Vilnius • 550 € / mėn.',
          bodyLines: [
            'Šviesus ir šiltas butas trečiame aukšte.',
            'Yra balkonas, skalbimo mašina ir didelė virtuvė.',
            'Be gyvūnų. Skambinti po 17:00.',
          ],
          footer: 'Tel. +370 600 12345',
        },
        questionLt: 'Kelintame aukšte yra nuomojamas butas?',
        questionEn: 'On which floor is the apartment?',
        options: ['Trečiame (3) aukšte', 'Antrame (2) aukšte', 'Pirmame (1) aukšte', 'Ketvirtame (4) aukšte'],
        correct: 'Trečiame (3) aukšte',
        topic: 'Būsto skelbimo skaitymas',
        explanation: 'Skelbime nurodyta: „trečiame aukšte“.',
      },
      {
        card: {
          kind: 'notice',
          header: 'NAMO BENDRIJOS PRANEŠIMAS',
          subHeader: 'Šeštadienis, 10:00 val.',
          bodyLines: [
            'Kieme vyks kaimynų susirinkimas.',
            'Aptarsime automobilių stovėjimo aikštelę ir kiemo apšvietimą.',
          ],
        },
        questionLt: 'Kur vyks kaimynų susirinkimas?',
        questionEn: 'Where will the neighbors’ meeting take place?',
        options: ['Kieme', 'Kavinėje', 'Savivaldybėje', 'Bibliotekoje'],
        correct: 'Kieme',
        topic: 'Vietininkas (kiemas -> kieme)',
        explanation: 'Pranešime parašyta: „Kieme vyks kaimynų susirinkimas“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Mano šeima nėra didelė. Turiu tėvus ir vieną jaunesnę seserį, kuri gyvena Kaune.',
        audioTranscriptEn: 'My family is not large. I have parents and one younger sister who lives in Kaunas.',
        questionLt: 'Kur gyvena kalbėtojo sesuo?',
        questionEn: 'Where does the speaker’s sister live?',
        options: ['Kaune', 'Vilniuje', 'Klaipėdoje', 'Šiauliuose'],
        correct: 'Kaune',
        topic: 'Šeima ir Vietininkas',
        explanation: 'Sesuo gyvena Kaune.',
        explanationEn: 'Listen for „kuri gyvena Kaune“ ("who lives in Kaunas"). „Kaune“ is the Locative (Vietininkas) form of Kaunas.',
      },
      {
        audioTextLt: 'Mūsų naujas butas labai patogus: yra du miegamieji, virtuvė ir balkonas, bet nėra garažo.',
        audioTranscriptEn: 'Our new apartment is very comfortable: there are two bedrooms, a kitchen, and a balcony, but there is no garage.',
        questionLt: 'Ko nėra naujame bute?',
        questionEn: 'What is missing in the new apartment?',
        options: ['Garažo', 'Balkono', 'Virtuvės', 'Miegamųjų'],
        correct: 'Garažo',
        topic: 'Kilmininkas po „nėra“',
        explanation: 'Kalbėtojas pasakė: „bet nėra garažo“.',
        explanationEn: 'The speaker ends with „bet nėra garažo“ ("but there is no garage"). „Nėra“ always takes the Genitive (Kilmininkas).',
      },
    ],
    writingPrompt: {
      title: 'Mano šeima ir namai (A1)',
      titleEn: 'My Family and Home (A1)',
      instructions: 'Trumpai aprašykite savo šeimą ir būstą (12–30 žodžių).',
      instructionsEn: 'Briefly describe your family and where you live (12–30 words).',
      bulletPoints: [
        'Parašykite, kokiame mieste gyvenate (naudokite Vietininką).',
        'Paminėkite, ar gyvenate bute, ar name, ir kiek yra kambarių.',
        'Parašykite vieną sakinį apie savo šeimą.',
      ],
      bulletPointsEn: [
        'Write which city you live in (use the Locative case / Vietininkas).',
        'Mention whether you live in an apartment or house, and how many rooms it has.',
        'Write one sentence about your family.',
      ],
      starterTemplateLt: 'Aš gyvenu [Vilniuje / Kaune]. Gyvenu bute / name, čia yra [...] kambariai. Mano šeima yra [...].',
      starterTemplateEn: 'I live in [Vilnius / Kaunas]. I live in an apartment / house, there are [...] rooms. My family is [...].',
      minWords: 12,
      maxWords: 30,
    },
  },

  {
    id: 'mod-04',
    order: 4,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė kategorija',
    titleLt: 'Maistas, kavinė ir parduotuvė',
    titleEn: 'Food, Café & Shopping',
    subtitle: 'Ordering, Galininkas, partitive Kilmininkas, norėčiau',
    grammarFocus: ['Galininkas (ką?)', 'Dalinis Kilmininkas (norėčiau kavos)', 'Atsiskaitymas'],
    passThreshold: 80,
    xpReward: 65,
    vocabPairs: [
      { lt: 'Šaltibarščiai su bulvėmis', en: 'Cold beetroot soup with potatoes' },
      { lt: 'Sąskaitą, prašau', en: 'The bill, please' },
      { lt: 'Ar galima mokėti kortele?', en: 'Can I pay by card?' },
      { lt: 'Be cukraus', en: 'Without sugar' },
      { lt: 'Norėčiau kavos su pienu', en: 'I would like coffee with milk', hint: '„Norėčiau“ su ė ir č, „kavos“ (Kilmininkas).' },
      { lt: 'Perku šviežią duoną', en: 'I buy fresh bread', hint: '„Šviežią duoną“ — Galininkas su š, ž ir ą.' },
    ],
    grammarDrills: [
      {
        sentence: 'Laba diena, norėčiau ___ su citrina, prašau.',
        sentenceEn: 'Good afternoon, I would like some tea with lemon, please.',
        options: ['arbatos', 'arbata', 'arbatą', 'arbatai'],
        correct: 'arbatos',
        topic: 'Dalinis Kilmininkas po „norėčiau“',
        explanation: 'Su „norėčiau“ ir gėrimais vartojamas Kilmininkas (ko?): arbatos, kavos, vandens.',
      },
      {
        sentence: 'Parduotuvėje aš perku juodą ___.',
        sentenceEn: 'At the shop I am buying dark bread.',
        options: ['duoną', 'duona', 'duonos', 'duonoje'],
        correct: 'duoną',
        topic: 'Galininkas (ką? -a -> -ą)',
        explanation: 'Po teigiamo veiksmažodžio „perku“ (ką?) „-a“ tampa „-ą“: duoną.',
      },
      {
        sentence: 'Aš geriu kavą be ___.',
        sentenceEn: 'I drink coffee without sugar.',
        options: ['cukraus', 'cukrus', 'cukrų', 'cukruje'],
        correct: 'cukraus',
        topic: 'Prielinksnis „be“ + Kilmininkas',
        explanation: 'Prielinksnis „be“ visada reikalauja Kilmininko: cukrus -> cukraus.',
      },
      {
        sentence: 'Ar galima atsiskaityti ___?',
        sentenceEn: 'Can I pay by card?',
        options: ['kortele', 'kortelė', 'kortelės', 'kortelę'],
        correct: 'kortele',
        topic: 'Įnagininkas (kuo? kortelė -> kortele)',
        explanation: 'Mokėjimo būdas reiškiamas Įnagininku: kortele, grynaisiais.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I would like black coffee, please',
        words: ['Norėčiau', 'juodos', 'kavos,', 'prašau'],
        correct: 'Norėčiau juodos kavos, prašau',
        topic: 'Mandagus užsakymas (Kilmininkas)',
        explanation: '„Norėčiau juodos kavos, prašau“ — tikslus dalinis Kilmininkas.',
      },
      {
        promptEn: 'Can I pay by card?',
        words: ['Ar', 'galima', 'mokėti', 'kortele?'],
        correct: 'Ar galima mokėti kortele?',
        topic: 'Atsiskaitymas kavinėje',
        explanation: '„Ar galima mokėti kortele?“ — kasdienė kavinės frazė.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'KAVINĖ „RŪTA“ — DIENOS PIETŪS',
          subHeader: '11:30–14:30',
          bodyLines: [
            'Šaltibarščiai su bulvėmis — 4,50 €',
            'Karštas patiekalas + sriuba — 7,90 €',
            'Obuolių pyragas — 2,80 €',
          ],
          footer: 'Atsiskaitymas kortele ir grynaisiais.',
        },
        questionLt: 'Kiek kainuoja karštas patiekalas su sriuba?',
        questionEn: 'How much is the hot main dish with soup?',
        options: ['7,90 €', '4,50 €', '2,80 €', '10,70 €'],
        correct: '7,90 €',
        topic: 'Kavinės meniu skaitymas',
        explanation: 'Meniu nurodyta: „Karštas patiekalas + sriuba — 7,90 €“.',
      },
      {
        card: {
          kind: 'sign',
          header: 'ŪKININKŲ TURGUS',
          subHeader: 'Švieži produktai kiekvieną šeštadienį',
          bodyLines: [
            'Naminis varškės sūris — 5 €',
            'Lietuviškas medus (500 g) — 6 €',
            'Atsiskaitymas tik grynaisiais.',
          ],
        },
        questionLt: 'Kaip galima atsiskaityti ūkininkų turguje?',
        questionEn: 'How can you pay at the farmers’ market?',
        options: ['Tik grynaisiais', 'Tik banko kortele', 'Kortele ir grynaisiais', 'Tik internetu'],
        correct: 'Tik grynaisiais',
        topic: 'Informacinio skelbimo skaitymas',
        explanation: 'Skelbime nurodyta: „Atsiskaitymas tik grynaisiais“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena! Norėčiau puodelio žaliosios arbatos be cukraus ir vienos bandelės su cinamonu.',
        audioTranscriptEn: 'Good afternoon! I would like a cup of green tea without sugar and one cinnamon bun.',
        questionLt: 'Kokio gėrimo užsisakė klientas?',
        questionEn: 'Which drink did the customer order?',
        options: ['Žaliosios arbatos be cukraus', 'Juodos kavos su pienu', 'Apelsinų sulčių', 'Gazuoto vandens'],
        correct: 'Žaliosios arbatos be cukraus',
        topic: 'Užsakymas kavinėje (klausymas)',
        explanation: 'Klientas paprašė žaliosios arbatos be cukraus.',
        explanationEn: 'The customer asks for „puodelio žaliosios arbatos be cukraus“ ("a cup of green tea without sugar").',
      },
      {
        audioTextLt: 'Atsiprašau, šaltibarščių šiandien jau nebėra, bet turime labai skanios grybų sriubos.',
        audioTranscriptEn: 'I am sorry, we are out of cold beet soup today, but we have very delicious mushroom soup.',
        questionLt: 'Kokią sriubą siūlo padavėja?',
        questionEn: 'Which soup does the server offer?',
        options: ['Grybų sriubos', 'Šaltibarščių', 'Pomidorų sriubos', 'Sriubos nėra'],
        correct: 'Grybų sriubos',
        topic: 'Kilmininkas (sriubos)',
        explanation: 'Padavėja pasiūlė grybų sriubos.',
        explanationEn: '„Šaltibarščių jau nebėra“ means cold beet soup is sold out; the server offers „grybų sriubos“ (mushroom soup).',
      },
    ],
    writingPrompt: {
      title: 'Kavinės užsakymas ir pirkinių sąrašas (A1)',
      titleEn: 'Café Order & Shopping List (A1)',
      instructions: 'Parašykite trumpą žinutę draugui, ką norėtumėte nusipirkti vakarienei (12–30 žodžių).',
      instructionsEn: 'Write a short message to a friend about what you want to buy for dinner (12–30 words).',
      bulletPoints: [
        'Parašykite 3 produktus, kuriuos perkate parduotuvėje (naudokite Galininką arba Kilmininką).',
        'Paminėkite, ko nemėgstate arba nevartojate (pvz., be cukraus).',
        'Paklauskite, ar draugas nori kavos arba arbatos.',
      ],
      bulletPointsEn: [
        'List 3 items you buy at the store (use Accusative or partitive Genitive).',
        'Mention something you do not like or do not consume (e.g., without sugar).',
        'Ask whether your friend wants coffee or tea.',
      ],
      starterTemplateLt: 'Labas! Parduotuvėje perku duonos, sūrio ir [...]. Aš nemėgstu [...]. Ar nori kavos ar arbatos?',
      starterTemplateEn: 'Hi! At the store I am buying bread, cheese, and [...]. I don’t like [...]. Do you want coffee or tea?',
      minWords: 12,
      maxWords: 30,
    },
  },

  {
    id: 'mod-05',
    order: 5,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė kategorija',
    titleLt: 'Miestas ir transportas',
    titleEn: 'City & Transport',
    subtitle: 'Directions, schedules, Įnagininkas for transport, į/iš/prie/ant',
    grammarFocus: ['Įnagininkas (autobusu, traukiniu)', 'į + Galininkas', 'iš / prie + Kilmininkas'],
    passThreshold: 80,
    xpReward: 65,
    vocabPairs: [
      { lt: 'Eikite tiesiai', en: 'Go straight ahead' },
      { lt: 'Pasukite į dešinę', en: 'Turn right' },
      { lt: 'Geležinkelio stotis', en: 'Railway station' },
      { lt: 'Prie Katedros aikštės', en: 'Next to Cathedral Square' },
      { lt: 'Kur yra stotelė?', en: 'Where is the bus stop?', hint: '„Stotelė“ baigiasi raide „ė“.' },
      { lt: 'Važiuoju autobusu į darbą', en: 'I go to work by bus', hint: 'Naudokite „ž“, „į“ ir „ą“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Į darbą aš dažniausiai važiuoju ___.',
        sentenceEn: 'I usually go to work by bus.',
        options: ['autobusu', 'autobusas', 'autobusą', 'autobuse'],
        correct: 'autobusu',
        topic: 'Įnagininkas (transporto priemonės)',
        explanation: 'Transporto priemonė visada eina Įnagininku (kuo?): autobusu, traukiniu.',
      },
      {
        sentence: 'Rytoj ryte mes važiuojame į ___ aplankyti draugų.',
        sentenceEn: 'Tomorrow morning we are traveling to Kaunas to visit friends.',
        options: ['Kauną', 'Kaunas', 'Kaune', 'Kauno'],
        correct: 'Kauną',
        topic: 'Prielinksnis „į“ + Galininkas',
        explanation: 'Prielinksnis „į“ reikalauja Galininko: Kaunas -> į Kauną.',
      },
      {
        sentence: 'Autobusas išvyksta iš ___ dešimtą valandą.',
        sentenceEn: 'The bus departs from the station at ten o’clock.',
        options: ['stoties', 'stotis', 'stotį', 'stotyje'],
        correct: 'stoties',
        topic: 'Prielinksnis „iš“ + Kilmininkas',
        explanation: 'Prielinksnis „iš“ reikalauja Kilmininko: stotis -> iš stoties.',
      },
      {
        sentence: 'Susitikime prie ___ penktą valandą.',
        sentenceEn: 'Let’s meet by the park at five o’clock.',
        options: ['parko', 'parkas', 'parką', 'parke'],
        correct: 'parko',
        topic: 'Prielinksnis „prie“ + Kilmininkas',
        explanation: 'Po prielinksnio „prie“ vartojamas Kilmininkas: parkas -> prie parko.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I travel to Trakai by train',
        words: ['Aš', 'važiuoju', 'į', 'Trakus', 'traukiniu'],
        correct: 'Aš važiuoju į Trakus traukiniu',
        topic: 'Kryptis (į + Galininkas) + Transportas (Įnagininkas)',
        explanation: '„Į Trakus“ (kur link?) + „traukiniu“ (kuo?).',
      },
      {
        promptEn: 'Excuse me, where is the pharmacy?',
        words: ['Atsiprašau,', 'kur', 'yra', 'vaistinė?'],
        correct: 'Atsiprašau, kur yra vaistinė?',
        topic: 'Kelio klausimas mieste',
        explanation: 'Mandagus klausimas: „Atsiprašau, kur yra vaistinė?“.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'sign',
          header: 'VILNIAUS GELEŽINKELIO STOTIS',
          subHeader: 'Išvykimai • Tvarkaraštis',
          bodyLines: [
            '14:15 • Vilnius – Kaunas • 3 kelias (greitasis)',
            '14:40 • Vilnius – Trakai • 1 kelias',
            '15:05 • Vilnius – Klaipėda • 2 kelias',
          ],
          footer: 'Bilietus įsigykite kasoje arba programėlėje.',
        },
        questionLt: 'Kelintą valandą išvyksta traukinys į Trakus?',
        questionEn: 'What time does the train to Trakai depart?',
        options: ['14:40', '14:15', '15:05', '13:40'],
        correct: '14:40',
        topic: 'Tvarkaraščio skaitymas',
        explanation: 'Traukinys „Vilnius – Trakai“ išvyksta 14:40 iš 1 kelio.',
      },
      {
        card: {
          kind: 'notice',
          header: 'VIEŠASIS TRANSPORTAS',
          subHeader: 'Bilietų informacija',
          bodyLines: [
            '30 minučių bilietas — 0,65 €',
            '60 minučių bilietas — 0,90 €',
            'Bilietą būtina aktyvuoti įlipus į autobusą.',
          ],
        },
        questionLt: 'Kiek kainuoja 60 minučių viešojo transporto bilietas?',
        questionEn: 'How much is a 60-minute public transport ticket?',
        options: ['0,90 €', '0,65 €', '1,55 €', 'Nemokamas'],
        correct: '0,90 €',
        topic: 'Transporto informacijos skaitymas',
        explanation: '60 minučių bilietas kainuoja 0,90 €.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Atsiprašau, kaip nueiti iki Katedros aikštės? Eikite tiesiai šia gatve ir po šviesoforo pasukite į kairę.',
        audioTranscriptEn: 'Excuse me, how do I walk to Cathedral Square? Go straight down this street and after the traffic light turn left.',
        questionLt: 'Kur reikia pasukti po šviesoforo?',
        questionEn: 'Which way should you turn after the traffic light?',
        options: ['Į kairę', 'Į dešinę', 'Atgal', 'Nereikia sukti'],
        correct: 'Į kairę',
        topic: 'Krypčių klausymas',
        explanation: 'Nurodyta: „po šviesoforo pasukite į kairę“.',
        explanationEn: 'Listen for „po šviesoforo pasukite į kairę“ ("after the traffic light turn left").',
      },
      {
        audioTextLt: 'Greitasis traukinys į Klaipėdą išvyksta iš antrojo kelio. Prašome pasiruošti bilietus.',
        audioTranscriptEn: 'The express train to Klaipėda departs from track 2. Please have your tickets ready.',
        questionLt: 'Iš kurio kelio išvyksta traukinys į Klaipėdą?',
        questionEn: 'From which track does the train to Klaipėda depart?',
        options: ['Iš 2 kelio', 'Iš 1 kelio', 'Iš 3 kelio', 'Iš 5 kelio'],
        correct: 'Iš 2 kelio',
        topic: 'Stoties pranešimo klausymas',
        explanation: 'Traukinys išvyksta iš antrojo (2) kelio.',
        explanationEn: '„Iš antrojo kelio“ means "from the second track (track 2)".',
      },
    ],
    writingPrompt: {
      title: 'Kaip atvykti pas mane (A1)',
      titleEn: 'How to Get to My Place (A1)',
      instructions: 'Parašykite draugui trumpą žinutę, kaip atvykti iki jūsų namų ar kavinės (12–30 žodžių).',
      instructionsEn: 'Write a short message to a friend explaining how to reach your home or a café (12–30 words).',
      bulletPoints: [
        'Parašykite, kokiu transportu geriausia važiuoti (Įnagininkas).',
        'Nurodykite stotelės arba gatvės pavadinimą.',
        'Duokite trumpą krypties nuorodą (tiesiai, į kairę / į dešinę).',
      ],
      bulletPointsEn: [
        'Say which transport is best to take (Instrumental case / Įnagininkas).',
        'Give the name of the bus stop or street.',
        'Give a short direction (straight, left / right).',
      ],
      starterTemplateLt: 'Labas! Geriausia važiuoti autobusu / troleibusu. Išlipk stotelėje [...]. Tada eik tiesiai ir suk į kairę / į dešinę.',
      starterTemplateEn: 'Hi! It is best to go by bus / trolleybus. Get off at [...] stop. Then walk straight and turn left / right.',
      minWords: 12,
      maxWords: 30,
    },
  },

  {
    id: 'mod-06',
    order: 6,
    cefr: 'A1',
    phaseLabel: 'A1 Bazinė Patikra',
    titleLt: 'Darbas, laisvalaikis ir A1 patikra',
    titleEn: 'Work, Hobbies & A1 Checkpoint',
    subtitle: 'Work, free time, Naudininkas, modal verbs, A1 Mock (>= 85% unlocks A2)',
    grammarFocus: ['Naudininkas (man patinka)', 'Modaliniai (galiu, noriu, turiu)', 'A1 visų linksnių patikra'],
    passThreshold: 85,
    isCheckpoint: true,
    timedMinutes: 12,
    xpReward: 90,
    vocabPairs: [
      { lt: 'Man patinka sportuoti', en: 'I like doing sports' },
      { lt: 'Laisvalaikiu skaitau knygas', en: 'In my free time I read books' },
      { lt: 'Aš dirbu biure', en: 'I work in an office' },
      { lt: 'Šeštadienį esu laisvas', en: 'On Saturday I am free' },
      { lt: 'Galiu šiek tiek kalbėti lietuviškai', en: 'I can speak a little Lithuanian', hint: 'Naudokite š, ė ir š.' },
      { lt: 'Man labai patinka keliauti', en: 'I really like to travel', hint: '„Man“ (Naudininkas) + „patinka“.' },
    ],
    grammarDrills: [
      {
        sentence: '___ labai patinka važiuoti dviračiu parke.',
        sentenceEn: 'I really like riding a bicycle in the park.',
        options: ['Man', 'Aš', 'Mane', 'Manimi'],
        correct: 'Man',
        topic: 'Naudininkas su „patinka“',
        explanation: 'Su veiksmažodžiu „patinka“ visada vartojamas Naudininkas (kam?): man, tau, jam, jai.',
      },
      {
        sentence: 'Laisvalaikiu aš mėgstu skaityti įdomias ___.',
        sentenceEn: 'In my free time I like reading interesting books.',
        options: ['knygas', 'knygos', 'knygų', 'knygose'],
        correct: 'knygas',
        topic: 'Daugiskaitos Galininkas (knygas)',
        explanation: 'Po „skaityti“ (ką?) moteriškos giminės daugiskaita baigiasi „-as“: knygas.',
      },
      {
        sentence: 'Šiandien negaliu susitikti, nes ___ baigti darbą.',
        sentenceEn: 'I cannot meet today because I have to finish work.',
        options: ['turiu', 'turi', 'turime', 'turėti'],
        correct: 'turiu',
        topic: 'Modalinis veiksmažodis „turėti“ + bendratis',
        explanation: '„Aš turiu baigti“ reiškia „I have to finish“.',
      },
      {
        sentence: 'Sekmadienį mes važiuojame ___ prie ežero.',
        sentenceEn: 'On Sunday we are driving to the lake by car.',
        options: ['automobiliu', 'automobilis', 'automobilį', 'automobilyje'],
        correct: 'automobiliu',
        topic: 'Įnagininkas (transportas)',
        explanation: 'Transporto priemonė: automobilis -> automobiliu.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I like listening to music in the evening',
        words: ['Vakare', 'man', 'patinka', 'klausytis', 'muzikos'],
        correct: 'Vakare man patinka klausytis muzikos',
        topic: 'Naudininkas + Kilmininkas (klausytis muzikos)',
        explanation: '„Man patinka“ (Naudininkas) + „klausytis muzikos“ (Kilmininkas).',
      },
      {
        promptEn: 'Can we meet on Saturday?',
        words: ['Ar', 'galime', 'susitikti', 'šeštadienį?'],
        correct: 'Ar galime susitikti šeštadienį?',
        topic: 'Modalinis „galėti“ + savaitės diena',
        explanation: '„Ar galime susitikti šeštadienį?“ — mandagus pasiūlymas.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'email',
          header: 'Tema: Susitikimas savaitgalį',
          subHeader: 'Nuo: tomas.petrauskas@pastas.lt',
          bodyLines: [
            'Labas, Monika!',
            'Penktadienį vakare negaliu susitikti, nes dirbu iki 20 valandos.',
            'Bet šeštadienį esu laisvas. Galime nueiti į kavinę Senamiestyje!',
          ],
          footer: 'Iki greito, Tomas',
        },
        questionLt: 'Kodėl Tomas negali susitikti penktadienį?',
        questionEn: 'Why can’t Tomas meet on Friday?',
        options: [
          'Nes jis dirba iki 20 valandos',
          'Nes jis išvyksta į Klaipėdą',
          'Nes kavinė uždaryta',
          'Nes jis serga',
        ],
        correct: 'Nes jis dirba iki 20 valandos',
        topic: 'A1 el. laiško skaitymas',
        explanation: 'Tomas aiškiai rašo: „dirbu iki 20 valandos“.',
      },
      {
        card: {
          kind: 'ad',
          header: 'LIETUVIŲ KALBOS KLUBAS',
          subHeader: 'Kiekvieną trečiadienį 18:30',
          bodyLines: [
            'Kviečiame visus A1 ir A2 lygio mokinius praktikuotis kalbėti lietuviškai!',
            'Vieta: Kavinė „Knygų kiemas“, Vilnius.',
            'Dalyvavimas nemokamas.',
          ],
        },
        questionLt: 'Kiek kainuoja dalyvavimas kalbos klube?',
        questionEn: 'How much does it cost to join the language club?',
        options: ['Nemokamas (0 €)', '5 €', '10 €', 'Tik su naryste'],
        correct: 'Nemokamas (0 €)',
        topic: 'Skelbimo supratimas (A1)',
        explanation: 'Skelbime parašyta: „Dalyvavimas nemokamas“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laisvalaikiu man labai patinka bėgioti Vingio parke ir savaitgaliais gaminti lietuviškus patiekalus.',
        audioTranscriptEn: 'In my free time I really like jogging in Vingis Park and cooking Lithuanian dishes on weekends.',
        questionLt: 'Kur kalbėtojas mėgsta bėgioti?',
        questionEn: 'Where does the speaker like to jog?',
        options: ['Vingio parke', 'Prie jūros', 'Sporto klube', 'Stadione Kaune'],
        correct: 'Vingio parke',
        topic: 'Laisvalaikis ir Vietininkas',
        explanation: 'Kalbėtojas paminėjo: „bėgioti Vingio parke“.',
        explanationEn: 'The speaker says „bėgioti Vingio parke“ ("to jog in Vingis Park"). „Parke“ is the Locative case.',
      },
      {
        audioTextLt: 'Aš dirbu dizaineriu nuo pirmadienio iki penktadienio, o šeštadienį lankau lietuvių kalbos kursus.',
        audioTranscriptEn: 'I work as a designer from Monday to Friday, and on Saturday I attend Lithuanian language classes.',
        questionLt: 'Kada kalbėtojas lanko lietuvių kalbos kursus?',
        questionEn: 'When does the speaker attend Lithuanian classes?',
        options: ['Šeštadienį', 'Pirmadienį', 'Penktadienį', 'Sekmadienį'],
        correct: 'Šeštadienį',
        topic: 'Darbas ir savaitės dienos',
        explanation: 'Kursai vyksta šeštadienį.',
        explanationEn: 'Listen for „o šeštadienį lankau lietuvių kalbos kursus“ ("and on Saturday I attend Lithuanian language classes").',
      },
    ],
    writingPrompt: {
      title: 'A1 Patikros laiškas draugui apie savaitgalį',
      titleEn: 'A1 Checkpoint Message About the Weekend',
      instructions: 'Parašykite draugui trumpą žinutę apie darbą ir savaitgalio planus (15–40 žodžių).',
      instructionsEn: 'Write a short message to a friend about work and your weekend plans (15–40 words).',
      bulletPoints: [
        'Pasisveikinkite ir paklauskite, kaip jam/jai sekasi.',
        'Parašykite, ką mėgstate veikti laisvalaikiu (naudokite „Man patinka...“).',
        'Pakvieskite susitikti šeštadienį arba sekmadienį.',
      ],
      bulletPointsEn: [
        'Say hello and ask how they are doing.',
        'Write what you like doing in your free time (use „Man patinka...“).',
        'Invite them to meet on Saturday or Sunday.',
      ],
      starterTemplateLt: 'Labas! Kaip tau sekasi? Laisvalaikiu man patinka [...]. Ar norėtum susitikti šeštadienį arba sekmadienį?',
      starterTemplateEn: 'Hi! How are you doing? In my free time I like [...]. Would you like to meet on Saturday or Sunday?',
      minWords: 15,
      maxWords: 40,
    },
  },

  // =========================================================================
  // PHASE 2 — A2 (UNITS 7–12)
  // =========================================================================
  {
    id: 'mod-07',
    order: 7,
    cefr: 'A2',
    phaseLabel: 'A2 I kategorija',
    titleLt: 'Praeitis ir pasakojimai',
    titleEn: 'The Past & Stories',
    subtitle: 'Būtasis kartinis laikas, past time markers (vakar, praeitą savaitę)',
    grammarFocus: ['Būtasis kartinis laikas (-au / -iau)', 'Eiti -> ėjau, Būti -> buvau', 'Praeities žymekliai'],
    passThreshold: 80,
    xpReward: 70,
    vocabPairs: [
      { lt: 'Praeitą savaitgalį', en: 'Last weekend' },
      { lt: 'Vakar vakare', en: 'Yesterday evening' },
      { lt: 'Aplankėme muziejų', en: 'We visited a museum' },
      { lt: 'Buvo labai smagu', en: 'It was a lot of fun' },
      { lt: 'Vakar aš buvau Vilniuje', en: 'Yesterday I was in Vilnius', hint: 'Naudokite „buvau“ ir „Vilniuje“.' },
      { lt: 'Mes žiūrėjome lietuvišką filmą', en: 'We watched a Lithuanian movie', hint: 'Nepamirškite ž, ū, ė, š ir ą.' },
    ],
    grammarDrills: [
      {
        sentence: 'Vakar vakare mes ___ labai įdomų lietuvišką filmą.',
        options: ['žiūrėjome', 'žiūrime', 'žiūrėsime', 'žiūrėjo'],
        correct: 'žiūrėjome',
        topic: 'Būtasis kartinis laikas (-ėme)',
        explanation: 'Žodis „vakar“ nurodo praeitį: žiūrėti -> mes žiūrėjome.',
      },
      {
        sentence: 'Ryte aš ___ į parduotuvę pėsčiomis.',
        options: ['ėjau', 'einu', 'eisiu', 'ėjo'],
        correct: 'ėjau',
        topic: 'Netaisyklingas būtasis laikas (eiti -> ėjau)',
        explanation: '„Eiti“ būtajame kartiniame laike: aš ėjau.',
      },
      {
        sentence: 'Praeitą vasarą jie ___ prie Baltijos jūros.',
        options: ['atostogavo', 'atostogauja', 'atostogaus', 'atostogavau'],
        correct: 'atostogavo',
        topic: 'Būtasis kartinis laikas (3 asmuo -o)',
        explanation: 'Trečiasis asmuo praeityje: jie atostogavo.',
      },
      {
        sentence: 'Šeštadienį restorane mes ___ cepelinų ir gėrėme giros.',
        options: ['valgėme', 'valgome', 'valgysime', 'valgė'],
        correct: 'valgėme',
        topic: 'Būtasis kartinis laikas (valgyti -> valgėme)',
        explanation: 'Su „mes“ būtajame laike: valgyti -> valgėme.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'Last weekend we went to Palanga',
        words: ['Praeitą', 'savaitgalį', 'mes', 'važiavome', 'į', 'Palangą'],
        correct: 'Praeitą savaitgalį mes važiavome į Palangą',
        topic: 'Būtasis kartinis laikas + kryptis',
        explanation: '„Praeitą savaitgalį“ + „važiavome“ (praeitis) + „į Palangą“ (Galininkas).',
      },
      {
        promptEn: 'Yesterday I met my friend',
        words: ['Vakar', 'aš', 'susitikau', 'su', 'draugu'],
        correct: 'Vakar aš susitikau su draugu',
        topic: 'Būtasis kartinis laikas + su + Įnagininkas',
        explanation: '„Susitikau“ (praeitis) + „su draugu“ (Įnagininkas).',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'email',
          header: 'Tema: Mano savaitgalis',
          subHeader: 'Nuo: lina@pastas.lt',
          bodyLines: [
            'Labas! Praeitą savaitgalį su draugais važiavome į Palangą.',
            'Šeštadienį vaikščiojome po botanikos parką ir valgėme žuvį, o sekmadienį grįžome į Kauną.',
            'Buvo šiek tiek vėjuota, bet labai gražu!',
          ],
        },
        questionLt: 'Kada Lina grįžo į Kauną?',
        questionEn: 'When did Lina return to Kaunas?',
        options: ['Sekmadienį', 'Šeštadienį', 'Penktadienį', 'Pirmadienį'],
        correct: 'Sekmadienį',
        topic: 'Praeities pasakojimo skaitymas (A2)',
        explanation: 'Laiške rašoma: „o sekmadienį grįžome į Kauną“.',
      },
      {
        card: {
          kind: 'notice',
          header: 'TRAKŲ ISTORIJOS MUZIEJUS',
          subHeader: 'Parodos apžvalga',
          bodyLines: [
            'Praeitą mėnesį muziejų aplankė daugiau nei 15 000 lankytojų.',
            'Populiariausia buvo viduramžių ginklų ekspozicija pilyje.',
          ],
        },
        questionLt: 'Kuri ekspozicija buvo populiariausia?',
        questionEn: 'Which exhibition was the most popular?',
        options: [
          'Viduramžių ginklų ekspozicija',
          'Šiuolaikinio meno paroda',
          'Fotografijų galerija',
          'Gintaro dirbtuvės',
        ],
        correct: 'Viduramžių ginklų ekspozicija',
        topic: 'A2 informacinis tekstas (praeitis)',
        explanation: 'Nurodyta: „Populiariausia buvo viduramžių ginklų ekspozicija“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Vakar po darbo ėjau į teatrą su kolegomis. Spektaklis truko dvi valandas ir visiems labai patiko.',
        questionLt: 'Kiek laiko truko spektaklis?',
        questionEn: 'How long did the play last?',
        options: ['Dvi valandas', 'Vieną valandą', 'Tris valandas', 'Pusę valandos'],
        correct: 'Dvi valandas',
        topic: 'Būtasis kartinis laikas (klausymas)',
        explanation: 'Spektaklis truko dvi valandas.',
      },
      {
        audioTextLt: 'Pernai vasarą pradėjau mokytis lietuvių kalbos, nes persikėliau dirbti į Vilnių.',
        questionLt: 'Kodėl kalbėtojas pradėjo mokytis lietuvių kalbos?',
        questionEn: 'Why did the speaker start learning Lithuanian?',
        options: [
          'Nes persikėlė dirbti į Vilnių',
          'Nes studijavo Klaipėdoje',
          'Nes laimėjo kelionę',
          'Nes gyveno Londone',
        ],
        correct: 'Nes persikėlė dirbti į Vilnių',
        topic: 'Priežastis ir praeitis (nes + būtasis laikas)',
        explanation: 'Kalbėtojas persikėlė dirbti į Vilnių.',
      },
    ],
    writingPrompt: {
      title: 'Laiškas draugui apie praeitą savaitgalį (A2)',
      instructions: 'Parašykite draugui laišką apie tai, ką veikėte praeitą savaitgalį (50–75 žodžiai).',
      bulletPoints: [
        'Pasisveikinkite ir parašykite, kur buvote (naudokite būtajį kartinį laiką).',
        'Papasakokite bent 2 veiklas, kurias darėte šeštadienį arba sekmadienį.',
        'Apibūdinkite, koks buvo oras ir ar jums patiko.',
        'Paklauskite apie draugo savaitgalį ir atsisveikinkite.',
      ],
      minWords: 50,
      maxWords: 75,
    },
  },

  {
    id: 'mod-08',
    order: 8,
    cefr: 'A2',
    phaseLabel: 'A2 I kategorija',
    titleLt: 'Ateities planai ir kelionės',
    titleEn: 'Future Plans & Travel',
    subtitle: 'Būsimasis laikas (-siu), conditional norėčiau/galėčiau, weather & hotels',
    grammarFocus: ['Būsimasis laikas (-siu/-si/-s)', 'Tariamoji nuosaka (galėčiau)', 'Viešbutis ir orai'],
    passThreshold: 80,
    xpReward: 70,
    vocabPairs: [
      { lt: 'Dvivietis kambarys', en: 'Double room' },
      { lt: 'Pusryčiai įskaičiuoti', en: 'Breakfast included' },
      { lt: 'Ar galėčiau rezervuoti?', en: 'Could I book / reserve?' },
      { lt: 'Kitą vasarą', en: 'Next summer' },
      { lt: 'Rytoj lis lietus', en: 'Tomorrow it will rain', hint: '„Lyti“ būsimajame laike -> „lis“.' },
      { lt: 'Aš važiuosiu į Nidą', en: 'I will travel to Nida', hint: 'Naudokite š, ž, į ir ą.' },
    ],
    grammarDrills: [
      {
        sentence: 'Kitą vasarą aš ___ į Nidą ir ilsėsiuosi prie jūros.',
        options: ['važiuosiu', 'važiavau', 'važiuoju', 'važiuočiau'],
        correct: 'važiuosiu',
        topic: 'Būsimasis laikas (-siu)',
        explanation: '„Kitą vasarą“ nurodo ateitį: važiuoti -> aš važiuosiu.',
      },
      {
        sentence: 'Ar ___ rezervuoti vienvietį kambarį dviem naktims?',
        options: ['galėčiau', 'galiu', 'galėjau', 'galėsiu'],
        correct: 'galėčiau',
        topic: 'Tariamoji nuosaka (mandagus prašymas)',
        explanation: '„Ar galėčiau...“ yra mandagiausia prašymo forma viešbutyje.',
      },
      {
        sentence: 'Sinoptikai sako, kad rytoj ___ šilta ir saulėta.',
        options: ['bus', 'buvo', 'yra', 'būsiu'],
        correct: 'bus',
        topic: 'Būti būsimajame laike (3 asmuo bus)',
        explanation: '„Būti“ 3-iojo asmens būsimajame laike yra trumpa forma „bus“.',
      },
      {
        sentence: 'Kitą mėnesį mes ___ naują lietuvių kalbos kursą.',
        options: ['pradėsime', 'pradėjome', 'pradedame', 'pradės'],
        correct: 'pradėsime',
        topic: 'Būsimasis laikas (mes -sime)',
        explanation: 'Su „mes“ būsimasis laikas sudaromas su „-sime“: pradėsime.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'Could I book a room for two nights?',
        words: ['Ar', 'galėčiau', 'rezervuoti', 'kambarį', 'dviem', 'naktims?'],
        correct: 'Ar galėčiau rezervuoti kambarį dviem naktims?',
        topic: 'Tariamoji nuosaka (viešbutis)',
        explanation: '„Ar galėčiau rezervuoti kambarį dviem naktims?“.',
      },
      {
        promptEn: 'Tomorrow it will be warm in Vilnius',
        words: ['Rytoj', 'Vilniuje', 'bus', 'šilta'],
        correct: 'Rytoj Vilniuje bus šilta',
        topic: 'Būsimasis laikas ir orai',
        explanation: '„Rytoj Vilniuje bus šilta“ — būsimasis laikas + Vietininkas.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'VIEŠBUTIS „GINTARAS“ — REZERVACIJA',
          subHeader: 'Atvykimas: rugpjūčio 12 d. (nuo 15:00)',
          bodyLines: [
            'Kambarys: Dvivietis su balkonu (2 naktys)',
            'Pusryčiai: Įskaičiuoti (07:30–10:00)',
            'Išvykimas: iki 12:00 val.',
          ],
          footer: 'Nemokama automobilių aikštelė svečiams.',
        },
        questionLt: 'Iki kelintos valandos reikia išvykti iš viešbučio?',
        questionEn: 'By what time must guests check out?',
        options: ['Iki 12:00 val.', 'Iki 10:00 val.', 'Iki 15:00 val.', 'Iki 14:00 val.'],
        correct: 'Iki 12:00 val.',
        topic: 'Viešbučio rezervacijos skaitymas',
        explanation: 'Rezervacijoje nurodyta: „Išvykimas: iki 12:00 val.“.',
      },
      {
        card: {
          kind: 'notice',
          header: 'ORŲ PROGNOZĖ SAVAITGALIUI',
          subHeader: 'Lietuva',
          bodyLines: [
            'Šeštadienis: +22 °C, saulėta, be lietaus.',
            'Sekmadienis: +17 °C, debesuota, po pietų lis.',
          ],
        },
        questionLt: 'Koks oras bus sekmadienį po pietų?',
        questionEn: 'What will the weather be like on Sunday afternoon?',
        options: ['Debesuota ir lis', 'Saulėta ir +22 °C', 'Snigs', 'Be lietaus'],
        correct: 'Debesuota ir lis',
        topic: 'Orų prognozės supratimas',
        explanation: 'Sekmadienį bus debesuota ir po pietų lis.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena! Norėčiau užsisakyti kambarį nuo penktadienio iki sekmadienio. Ar pusryčiai įskaičiuoti į kainą?',
        questionLt: 'Kiek naktų svečias nori pasilikti viešbutyje?',
        questionEn: 'How many nights does the guest want to stay?',
        options: ['Dvi naktis (V–VII)', 'Vieną naktį', 'Keturias naktis', 'Savaitę'],
        correct: 'Dvi naktis (V–VII)',
        topic: 'Kelionių klausymas (A2)',
        explanation: 'Nuo penktadienio iki sekmadienio yra 2 naktys.',
      },
      {
        audioTextLt: 'Kitą mėnesį skrisime į Rygą, o rudenį planuojame savaitę keliauti po Žemaitiją automobiliu.',
        questionLt: 'Kaip jie planuoja keliauti po Žemaitiją?',
        questionEn: 'How do they plan to travel around Žemaitija?',
        options: ['Automobiliu', 'Lėktuvu', 'Traukiniu', 'Dviračiu'],
        correct: 'Automobiliu',
        topic: 'Ateities planai ir Įnagininkas',
        explanation: 'Jie planuoja keliauti automobiliu.',
      },
    ],
    writingPrompt: {
      title: 'Viešbučio rezervacijos el. laiškas (A2)',
      instructions: 'Parašykite el. laišką viešbučiui Nidoje dėl kambario rezervacijos (50–75 žodžiai).',
      bulletPoints: [
        'Mandagiai pasisveikinkite ir nurodykite atvykimo bei išvykimo datas.',
        'Parašykite, kokio kambario norėtumėte (naudokite „norėčiau“ / „galėčiau“).',
        'Paklauskite apie pusryčius ir kainą.',
        'Mandagiai atsisveikinkite.',
      ],
      minWords: 50,
      maxWords: 75,
    },
  },

  {
    id: 'mod-09',
    order: 9,
    cefr: 'A2',
    phaseLabel: 'A2 I kategorija',
    titleLt: 'Sveikata ir vaistinė',
    titleEn: 'Health & Pharmacy',
    subtitle: 'Body parts, Man skauda + Galininkas, polite Imperative (-kite)',
    grammarFocus: ['Man skauda + Galininkas', 'Liepiamoji nuosaka (-kite)', 'Vaistinė ir klinika'],
    passThreshold: 80,
    xpReward: 70,
    vocabPairs: [
      { lt: 'Šeimos gydytojas', en: 'Family doctor' },
      { lt: 'Turiu temperatūros', en: 'I have a fever' },
      { lt: 'Vaistai nuo peršalimo', en: 'Cold medicine' },
      { lt: 'Gerkite daug vandens', en: 'Drink plenty of water (polite)' },
      { lt: 'Man skauda galvą', en: 'My head hurts', hint: '„Galvą“ — Galininkas su nosine „ą“.' },
      { lt: 'Man skauda gerklę', en: 'My throat hurts', hint: '„Gerklę“ — Galininkas su nosine „ę“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Atsiprašau, negaliu ateiti į darbą — man labai skauda ___.',
        options: ['galvą', 'galva', 'galvos', 'galvoje'],
        correct: 'galvą',
        topic: 'Man skauda + Galininkas (ką?)',
        explanation: 'Po „Man skauda“ visada vartojamas Galininkas: galva -> galvą.',
      },
      {
        sentence: 'Gydytoja patarė: „___ šiltos arbatos ir tris dienas pailsėkite.“',
        options: ['Gerkite', 'Geriate', 'Gėrėte', 'Gersite'],
        correct: 'Gerkite',
        topic: 'Mandagi liepiamoji nuosaka (-kite)',
        explanation: 'Mandagi liepiamoji nuosaka (Jūs): gerti -> gerkite.',
      },
      {
        sentence: 'Vaistinėje paprašiau vaistų nuo ___.',
        options: ['kosulio', 'kosulys', 'kosulį', 'kosulyje'],
        correct: 'kosulio',
        topic: 'Prielinksnis „nuo“ + Kilmininkas',
        explanation: 'Po „nuo“ vartojamas Kilmininkas: kosulys -> nuo kosulio.',
      },
      {
        sentence: 'Jau antrą dieną man skauda ___ ir nugarą.',
        options: ['gerklę', 'gerklė', 'gerklės', 'gerklėje'],
        correct: 'gerklę',
        topic: 'Man skauda + Galininkas (-ė -> -ę)',
        explanation: '„Gerklė“ Galininke tampa „gerklę“ (su nosine „ę“).',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'Please take one tablet after a meal',
        words: ['Vartokite', 'po', 'vieną', 'tabletę', 'po', 'valgio'],
        correct: 'Vartokite po vieną tabletę po valgio',
        topic: 'Liepiamoji nuosaka (-kite) vaistinėje',
        explanation: 'Mandagi vaistininko instrukcija: „Vartokite po vieną tabletę po valgio“.',
      },
      {
        promptEn: 'I want to book a doctor visit',
        words: ['Norėčiau', 'užsiregistruoti', 'pas', 'šeimos', 'gydytoją'],
        correct: 'Norėčiau užsiregistruoti pas šeimos gydytoją',
        topic: 'Registracija pas gydytoją',
        explanation: '„Pas“ + Galininkas: pas šeimos gydytoją.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'VAISTINĖS INSTRUKCIJA',
          subHeader: 'Tabletės nuo peršalimo',
          bodyLines: [
            'Vartoti po 1 tabletę 2 kartus per dieną po valgio.',
            'Užsigerti stikline vandens.',
            'Nevartoti ilgiau nei 5 dienas be gydytojo konsultacijos.',
          ],
        },
        questionLt: 'Kaip reikia vartoti šias tabletes?',
        questionEn: 'How should these tablets be taken?',
        options: [
          'Po 1 tabletę 2 kartus per dieną po valgio',
          'Po 2 tabletes nevalgius',
          'Tik prieš miegą vieną kartą',
          'Ištirpinti kavoje',
        ],
        correct: 'Po 1 tabletę 2 kartus per dieną po valgio',
        topic: 'Vaistų instrukcijos skaitymas',
        explanation: 'Instrukcijoje aiškiai nurodyta: „po 1 tabletę 2 kartus per dieną po valgio“.',
      },
      {
        card: {
          kind: 'hours',
          header: 'ŠEIMOS KLINIKA „SVEIKATA“',
          subHeader: 'Registratūra',
          bodyLines: [
            'Skubi pagalba: I–V 08:00–20:00',
            'Kraujo tyrimai atliekami tik ryte: 07:30–10:30.',
            'Būtina išankstinė registracija.',
          ],
        },
        questionLt: 'Kuriuo metu atliekami kraujo tyrimai?',
        questionEn: 'During what hours are blood tests performed?',
        options: ['07:30–10:30', '08:00–20:00', 'Po pietų', 'Tik šeštadieniais'],
        correct: '07:30–10:30',
        topic: 'Klinikos darbo laikas',
        explanation: 'Kraujo tyrimai atliekami ryte 07:30–10:30.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena, gydytoja. Nuo vakar vakaro man skauda gerklę ir turiu trisdešimt aštuonių laipsnių temperatūros.',
        questionLt: 'Kokia yra paciento temperatūra?',
        questionEn: 'What is the patient’s temperature?',
        options: ['38 °C', '36,6 °C', '40 °C', 'Temperatūros neturi'],
        correct: '38 °C',
        topic: 'Simptomai ir skaičiai (klausymas)',
        explanation: 'Trisdešimt aštuoni laipsniai = 38 °C.',
      },
      {
        audioTextLt: 'Pailsėkite namuose tris dienas, gerkite daug šiltos arbatos ir venkite šaltų gėrimų.',
        questionLt: 'Kiek dienų gydytoja pataria ilsėtis namuose?',
        questionEn: 'For how many days does the doctor advise resting at home?',
        options: ['Tris dienas', 'Vieną dieną', 'Septynias dienas', 'Dvi savaites'],
        correct: 'Tris dienas',
        topic: 'Liepiamoji nuosaka (klausymas)',
        explanation: 'Gydytoja patarė ilsėtis tris dienas.',
      },
    ],
    writingPrompt: {
      title: 'Žinutė vadovui dėl ligos (A2)',
      instructions: 'Jūs peršalote ir negalite ateiti į darbą. Parašykite trumpą el. laišką vadovui (50–75 žodžiai).',
      bulletPoints: [
        'Mandagiai pasisveikinkite ir paaiškinkite, kodėl negalite atvykti.',
        'Apibūdinkite 2 simptomus (naudokite „Man skauda + Galininką“).',
        'Parašykite, kad užsiregistravote pas gydytoją ir kada planuojate grįžti.',
        'Mandagiai atsisveikinkite.',
      ],
      minWords: 50,
      maxWords: 75,
    },
  },

  {
    id: 'mod-10',
    order: 10,
    cefr: 'A2',
    phaseLabel: 'A2 I kategorija',
    titleLt: 'Paslaugos ir oficialūs reikalai',
    titleEn: 'Services & Official Matters',
    subtitle: 'Bank, post office, municipality, reflexive verbs (-si/-is), plural cases',
    grammarFocus: ['Sangrąžiniai veiksmažodžiai (-si-)', 'Daugiskaitos linksniai (-ų, -ams)', 'Bankas ir paštas'],
    passThreshold: 80,
    xpReward: 75,
    vocabPairs: [
      { lt: 'Asmens tapatybės kortelė', en: 'Identity card' },
      { lt: 'Atsiimti siuntą pašte', en: 'To pick up a parcel at the post office' },
      { lt: 'Banko sąskaita', en: 'Bank account' },
      { lt: 'Pateikti prašymą', en: 'To submit an application' },
      { lt: 'Noriu užsiregistruoti internetu', en: 'I want to register online', hint: '„Už-si-registruoti“ — dalelytė -si- viduje.' },
      { lt: 'Noriu atsidaryti banko sąskaitą', en: 'I want to open a bank account', hint: '„Sąskaitą“ turi dvi nosines „ą“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Aš noriu ___ pas specialistą internetu.',
        options: ['užsiregistruoti', 'užregistruotisi', 'registruotisi', 'užsiregistruoja'],
        correct: 'užsiregistruoti',
        topic: 'Sangrąžinė dalelytė „-si-“ su priešdėliu',
        explanation: 'Su priešdėliu „už-“ sangrąžinė dalelytė keliasi į vidų: už-si-registruoti.',
      },
      {
        sentence: 'Prašome pateikti visų reikalingų ___ kopijas.',
        options: ['dokumentų', 'dokumentai', 'dokumentus', 'dokumentams'],
        correct: 'dokumentų',
        topic: 'Daugiskaitos Kilmininkas (-ų)',
        explanation: 'Daugiskaitos Kilmininkas visada baigiasi nosine „-ų“: dokumentų.',
      },
      {
        sentence: 'Klientų aptarnavimo skyrius padeda visiems ___.',
        options: ['gyventojams', 'gyventojų', 'gyventojus', 'gyventojai'],
        correct: 'gyventojams',
        topic: 'Daugiskaitos Naudininkas (-ams)',
        explanation: 'Po veiksmažodžio „padėti“ (kam?) vartojamas Naudininkas: gyventojams.',
      },
      {
        sentence: 'Šiandien banke aš ___ naują mokėjimo kortelę.',
        options: ['atsiėmiau', 'atsiimu', 'atsiimsiu', 'atsiėmė'],
        correct: 'atsiėmiau',
        topic: 'Sangrąžinis veiksmažodis praeityje (atsiimti -> atsiėmiau)',
        explanation: 'Atliktas veiksmas šiandien: aš atsiėmiau.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I want to pick up a parcel',
        words: ['Laba', 'diena,', 'noriu', 'atsiimti', 'siuntą'],
        correct: 'Laba diena, noriu atsiimti siuntą',
        topic: 'Pašto paslaugos (sangrąžinis + Galininkas)',
        explanation: '„Atsiimti“ (at-si-imti) + „siuntą“ (Galininkas).',
      },
      {
        promptEn: 'You need an identity document',
        words: ['Jums', 'reikia', 'asmens', 'tapatybės', 'dokumento'],
        correct: 'Jums reikia asmens tapatybės dokumento',
        topic: 'Reikia + Kilmininkas',
        explanation: 'Po „reikia“ vartojamas Kilmininkas: dokumento.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'LIETUVOS PAŠTAS — PRANEŠIMAS',
          subHeader: 'Siunta Nr. LT849201',
          bodyLines: [
            'Jūsų siunta atvyko į Centrinį pašto skyrių.',
            'Atsiimdami pateikite asmens tapatybės dokumentą.',
            'Siunta saugoma 14 kalendorinių dienų.',
          ],
        },
        questionLt: 'Kiek dienų siunta saugoma pašte?',
        questionEn: 'For how many days is the parcel kept at the post office?',
        options: ['14 dienų', '7 dienas', '30 dienų', '3 dienas'],
        correct: '14 dienų',
        topic: 'Oficialaus pranešimo skaitymas',
        explanation: 'Pranešime nurodyta: „Siunta saugoma 14 kalendorinių dienų“.',
      },
      {
        card: {
          kind: 'notice',
          header: 'BANKO SKYRIUS',
          subHeader: 'Svarbi informacija klientams',
          bodyLines: [
            'Klientai aptarnaujami tik pagal išankstinę registraciją internetu arba telefonu.',
            'Sąskaitos atidarymas trunka apie 20 minučių.',
          ],
        },
        questionLt: 'Kaip reikia užsiregistruoti į banko skyrių?',
        questionEn: 'How must you book an appointment at the bank branch?',
        options: ['Internetu arba telefonu', 'Tik atvykus gyvai', 'Tik paštu', 'Registracija nereikalinga'],
        correct: 'Internetu arba telefonu',
        topic: 'Paslaugų informacijos skaitymas',
        explanation: 'Nurodyta: „pagal išankstinę registraciją internetu arba telefonu“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Laba diena! Norėčiau atsidaryti banko sąskaitą. Kokius dokumentus turiu pateikti?',
        questionLt: 'Ko klientas nori banke?',
        questionEn: 'What does the customer want to do at the bank?',
        options: ['Atsidaryti banko sąskaitą', 'Uždaryti sąskaitą', 'Pasiimti paskolą', 'Išsikeisti valiutą'],
        correct: 'Atsidaryti banko sąskaitą',
        topic: 'Banko dialogas (klausymas)',
        explanation: 'Klientas pasakė: „Norėčiau atsidaryti banko sąskaitą“.',
      },
      {
        audioTextLt: 'Jūsų nauja asmens kortelė bus paruošta po penkių darbo dienų. Pranešime jums SMS žinute.',
        questionLt: 'Kaip klientas sužinos, kad kortelė paruošta?',
        questionEn: 'How will the customer be notified that the card is ready?',
        options: ['SMS žinute', 'Laišku paštu', 'Skambučiu', 'Turi patikrinti pats'],
        correct: 'SMS žinute',
        topic: 'Įnagininkas (SMS žinute)',
        explanation: 'Bus pranešta SMS žinute.',
      },
    ],
    writingPrompt: {
      title: 'Oficialus paklausimas savivaldybei arba bankui (A2)',
      instructions: 'Parašykite trumpą oficialų el. laišką bankui dėl naujos sąskaitos atidarymo (55–80 žodžių).',
      bulletPoints: [
        'Oficialiai pasisveikinkite (Laba diena, gerbiamieji...).',
        'Paaiškinkite, kad norite atsidaryti banko sąskaitą (sangrąžinis veiksmažodis).',
        'Paklauskite, kokių dokumentų reikia ir kada galite atvykti.',
        'Oficialiai atsisveikinkite (Pagarbiai, ...).',
      ],
      minWords: 55,
      maxWords: 80,
    },
  },

  {
    id: 'mod-11',
    order: 11,
    cefr: 'A2',
    phaseLabel: 'A2 I kategorija',
    titleLt: 'Nuomonė, lyginimas ir laiškai',
    titleEn: 'Opinions, Comparisons & Letters',
    subtitle: 'Comparative/superlative adjectives, nes/todėl/bet/kad/kai, 60–80 word letters',
    grammarFocus: ['Būdvardžių laipsniai (-esnis / -iausias)', 'Jungtukai nes, todėl, bet, kad, kai', 'A2 laiškas'],
    passThreshold: 80,
    xpReward: 75,
    vocabPairs: [
      { lt: 'Mano nuomone', en: 'In my opinion' },
      { lt: 'Didesnis už Kauną', en: 'Bigger than Kaunas' },
      { lt: 'Geriausias pasirinkimas', en: 'The best choice' },
      { lt: 'Todėl nusprendžiau', en: 'Therefore I decided' },
      { lt: 'Mano nuomone, ši knyga yra geresnė', en: 'In my opinion, this book is better', hint: 'Naudokite š ir ė („geresnė“).' },
      { lt: 'Lijo, todėl likome namuose', en: 'It rained, so we stayed home', hint: '„Todėl“ jungia pasekmę.' },
    ],
    grammarDrills: [
      {
        sentence: 'Šiandien labai lijo, ___ mes nusprendėme likti namuose.',
        options: ['todėl', 'nes', 'kad', 'nors'],
        correct: 'todėl',
        topic: 'Jungtukas „todėl“ (pasekmė) vs. „nes“ (priežastis)',
        explanation: '„Todėl“ (therefore/so) įveda pasekmę, o „nes“ (because) — priežastį.',
      },
      {
        sentence: 'Vilnius yra ___ už Kauną.',
        options: ['didesnis', 'didžiausias', 'didelė', 'dideli'],
        correct: 'didesnis',
        topic: 'Aukštesnysis laipsnis (-esnis + už)',
        explanation: 'Lyginant du objektus su „už“, vartojamas aukštesnysis laipsnis: didesnis.',
      },
      {
        sentence: 'Manau, ___ lietuvių kalba tampa lengvesnė, kai praktikuojiesi kasdien.',
        options: ['kad', 'todėl', 'bet', 'nes'],
        correct: 'kad',
        topic: 'Jungtukas „kad“ po „manau“',
        explanation: 'Nuomonei reikšti po „manau“ visada eina kablelis ir „kad“.',
      },
      {
        sentence: 'Nida yra vienas ___ Lietuvos kurortų.',
        options: ['gražiausių', 'gražesnis', 'gražus', 'graži'],
        correct: 'gražiausių',
        topic: 'Aukščiausiasis laipsnis (-iausias)',
        explanation: 'Po „vienas“ vartojamas aukščiausiojo laipsnio daugiskaitos Kilmininkas: gražiausių.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I think that this café is quieter',
        words: ['Manau,', 'kad', 'ši', 'kavinė', 'yra', 'ramesnė'],
        correct: 'Manau, kad ši kavinė yra ramesnė',
        topic: 'Nuomonė + aukštesnysis laipsnis',
        explanation: '„Manau, kad...“ + moteriška giminė „ramesnė“.',
      },
      {
        promptEn: 'I could not come because I was working',
        words: ['Negalėjau', 'ateiti,', 'nes', 'dirbau'],
        correct: 'Negalėjau ateiti, nes dirbau',
        topic: 'Jungtukas „nes“ (priežastis)',
        explanation: 'Prieš jungtuką „nes“ visada dedamas kablelis.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'email',
          header: 'Tema: Naujas sporto klubas',
          subHeader: 'Nuo: darius@pastas.lt',
          bodyLines: [
            'Sveika, Egle!',
            'Pradėjau lankyti naują sporto klubą prie darbo.',
            'Jis yra modernesnis ir švaresnis už senąjį, o narystė netgi pigesnė.',
            'Jei nori, kitą savaitę galime nueiti kartu!',
          ],
          footer: 'Linkėjimai, Darius',
        },
        questionLt: 'Kuo naujas sporto klubas geresnis už senąjį?',
        questionEn: 'How is the new gym better than the old one?',
        options: [
          'Modernesnis, švaresnis ir pigesnis',
          'Arčiau jūros',
          'Turi baseiną ant stogo',
          'Dirba tik savaitgaliais',
        ],
        correct: 'Modernesnis, švaresnis ir pigesnis',
        topic: 'Aukštesniojo laipsnio skaitymas',
        explanation: 'Laiške išvardinti trys privalumai: modernesnis, švaresnis ir pigesnis.',
      },
      {
        card: {
          kind: 'email',
          header: 'Tema: Gyvenimas užmiestyje ar centre?',
          subHeader: 'Nuo: ruta@pastas.lt',
          bodyLines: [
            'Mano nuomone, gyventi miesto centre patogiau, nes viskas pasiekiama pėsčiomis.',
            'Tačiau užmiestyje tyliau ir oras švaresnis, todėl savaitgaliais mėgstu išvažiuoti į gamtą.',
          ],
        },
        questionLt: 'Kodėl Rūta mano, kad gyventi centre patogiau?',
        questionEn: 'Why does Rūta think living in the city center is more convenient?',
        options: [
          'Nes viskas pasiekiama pėsčiomis',
          'Nes ten tyliau',
          'Nes butai pigesni',
          'Nes ten daugiau miškų',
        ],
        correct: 'Nes viskas pasiekiama pėsčiomis',
        topic: 'Nuomonės ir jungtukų supratimas',
        explanation: 'Rūta rašo: „nes viskas pasiekiama pėsčiomis“.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Manau, kad keliauti traukiniu yra patogiau nei autobusu, nes galima ramiai skaityti knygą arba dirbti kompiuteriu.',
        questionLt: 'Kodėl kalbėtojas renkasi traukinį?',
        questionEn: 'Why does the speaker prefer the train?',
        options: [
          'Nes galima ramiai skaityti ar dirbti',
          'Nes bilietas visada nemokamas',
          'Nes stotis prie pat namų',
          'Nes autobusai nevažiuoja',
        ],
        correct: 'Nes galima ramiai skaityti ar dirbti',
        topic: 'Lyginimas ir priežastis (klausymas)',
        explanation: 'Traukinyje galima ramiai skaityti ar dirbti.',
      },
      {
        audioTextLt: 'Ši kavinė yra brangesnė už kitas, bet jų kava ir šviežios bandelės tikrai geriausios mieste.',
        questionLt: 'Ką kalbėtojas sako apie kavinės kainas?',
        questionEn: 'What does the speaker say about the café’s prices?',
        options: ['Ji brangesnė už kitas', 'Ji pigiausia mieste', 'Kava nemokama', 'Kainų nežino'],
        correct: 'Ji brangesnė už kitas',
        topic: 'Būdvardžių laipsniai (brangesnė, geriausios)',
        explanation: 'Kavinė brangesnė, bet kava geriausia.',
      },
    ],
    writingPrompt: {
      title: 'Laiškas draugui su rekomendacija (A2 • 60–80 žodžių)',
      instructions: 'Parašykite draugui laišką rekomenduodami mėgstamą kavinę, miestą ar sporto klubą (60–80 žodžių).',
      bulletPoints: [
        'Pasisveikinkite ir parašykite, ką rekomenduojate.',
        'Palyginkite su kita vieta (naudokite aukštesnįjį laipsnį: geresnis / pigesnis / jaukesnis).',
        'Panaudokite bent du jungtukus (nes, todėl, bet, kad).',
        'Pakvieskite apsilankyti kartu ir atsisveikinkite.',
      ],
      minWords: 60,
      maxWords: 80,
    },
  },

  {
    id: 'mod-12',
    order: 12,
    cefr: 'A2',
    phaseLabel: 'NŠA A2 Egzamino Simuliacija',
    titleLt: 'NŠA egzamino simuliacija',
    titleEn: 'Full NŠA A1–A2 Mock Exam',
    subtitle: 'Full 4-skill timed NŠA simulation (>= 85% for NŠA Readiness)',
    grammarFocus: ['Visi 7 linksniai', '3 laikai + nuosakos', 'Skaitymas, klausymas ir rašymas'],
    passThreshold: 85,
    isCheckpoint: true,
    timedMinutes: 20,
    xpReward: 150,
    vocabPairs: [
      { lt: 'Valstybinės kalbos egzaminas', en: 'State language exam' },
      { lt: 'Klientų aptarnavimo skyrius', en: 'Customer service department' },
      { lt: 'Praeitą mėnesį lankiausi', en: 'Last month I visited' },
      { lt: 'Pagarbiai', en: 'Sincerely / Respectfully' },
      { lt: 'Aš mokausi lietuvių kalbos', en: 'I am learning the Lithuanian language', hint: '„Lietuvių“ su nosine „ų“.' },
      { lt: 'Rytoj aš atsikelsiu anksti', en: 'Tomorrow I will wake up early', hint: 'Sangrąžinis būsimasis laikas: „atsikelsiu“.' },
    ],
    grammarDrills: [
      {
        sentence: 'Vakar parduotuvėje nebuvo šviežio ___, todėl nusipirkau sūrio.',
        options: ['pieno', 'pienas', 'pieną', 'piene'],
        correct: 'pieno',
        topic: 'Kilmininkas po neiginio „nebuvo“',
        explanation: 'Po „nebuvo“ visada vartojamas Kilmininkas: pienas -> pieno.',
      },
      {
        sentence: 'Rytoj ryte aš ___ anksti, nes turiu kalbos egzaminą.',
        options: ['atsikelsiu', 'atsikėliau', 'atsikeliu', 'kelsiu'],
        correct: 'atsikelsiu',
        topic: 'Sangrąžinis veiksmažodis būsimajame laike',
        explanation: '„Rytoj“ -> būsimasis laikas: atsikelti -> atsikelsiu.',
      },
      {
        sentence: 'Praeitą savaitę mes ___ į Trakus ir aplankėme pilį.',
        options: ['važiavome', 'važiuojame', 'važiuosime', 'važiavo'],
        correct: 'važiavome',
        topic: 'Būtasis kartinis laikas (mes -ome)',
        explanation: 'Praeities žymeklis „praeitą savaitę“ -> mes važiavome.',
      },
      {
        sentence: 'Ar galėtumėte pasakyti, kada prasideda registracija į ___?',
        options: ['egzaminą', 'egzaminas', 'egzamino', 'egzamine'],
        correct: 'egzaminą',
        topic: 'Prielinksnis „į“ + Galininkas',
        explanation: 'Po „į“ vartojamas Galininkas: egzaminas -> į egzaminą.',
      },
    ],
    sentenceBuilders: [
      {
        promptEn: 'I am learning Lithuanian because I live in Vilnius',
        words: ['Mokausi', 'lietuvių', 'kalbos,', 'nes', 'gyvenu', 'Vilniuje'],
        correct: 'Mokausi lietuvių kalbos, nes gyvenau Vilniuje'.replace('gyvenau', 'gyvenu'),
        topic: 'Sangrąžinis + Kilmininkas + jungtukas „nes“ + Vietininkas',
        explanation: '„Mokausi lietuvių kalbos, nes gyvenu Vilniuje“.',
      },
      {
        promptEn: 'Next year I will travel around Lithuania',
        words: ['Kitais', 'metais', 'aš', 'keliausiu', 'po', 'Lietuvą'],
        correct: 'Kitais metais aš keliausiu po Lietuvą',
        topic: 'Būsimasis laikas + po + Galininkas',
        explanation: '„Kitais metais“ -> būsimasis laikas „keliausiu“ + „po Lietuvą“.',
      },
    ],
    readingCards: [
      {
        card: {
          kind: 'notice',
          header: 'VILNIAUS MIESTO SAVIVALDYBĖ',
          subHeader: 'Informacija gyventojams',
          bodyLines: [
            'Registracija į nemokamus lietuvių kalbos kursus vyksta iki spalio 20 d.',
            'Prašymus galima pateikti internetu arba Klientų aptarnavimo skyriuje.',
            'Vietų skaičius ribotas.',
          ],
          footer: 'www.vilnius.lt',
        },
        questionLt: 'Iki kada vyksta registracija į lietuvių kalbos kursus?',
        questionEn: 'Until when is registration open for the Lithuanian courses?',
        options: ['Iki spalio 20 d.', 'Iki lapkričio 1 d.', 'Tik sekmadieniais', 'Registracija baigėsi'],
        correct: 'Iki spalio 20 d.',
        topic: 'NŠA A2 oficialios informacijos skaitymas',
        explanation: 'Aiškiai nurodyta: „iki spalio 20 d.“.',
      },
      {
        card: {
          kind: 'email',
          header: 'Tema: NŠA egzamino patvirtinimas',
          subHeader: 'Nuo: egzaminai@nsa.smm.lt',
          bodyLines: [
            'Gerbiamas kandidate,',
            'Jūsų I kategorijos (A2) egzaminas vyks šeštadienį 09:30 val., 204 auditorijoje.',
            'Prašome atvykti prieš 15 minučių su asmens tapatybės dokumentu.',
          ],
        },
        questionLt: 'Kelintą valandą kandidatas turi atvykti į egzaminą?',
        questionEn: 'By what time should the candidate arrive?',
        options: ['09:15 (prieš 15 min.)', '09:30', '10:00', '08:30'],
        correct: '09:15 (prieš 15 min.)',
        topic: 'NŠA egzamino el. laiško skaitymas',
        explanation: 'Egzaminas 09:30, prašoma atvykti prieš 15 minučių -> 09:15.',
      },
    ],
    listeningItems: [
      {
        audioTextLt: 'Dėmesio! Primename, kad valstybinės kalbos egzamino klausymo dalyje kiekvienas garso įrašas leidžiamas du kartus.',
        questionLt: 'Kiek kartų leidžiamas garso įrašas NŠA egzamine?',
        questionEn: 'How many times is each audio recording played in the NŠA exam?',
        options: ['Du kartus (2)', 'Vieną kartą (1)', 'Tris kartus (3)', 'Neribotai'],
        correct: 'Du kartus (2)',
        topic: 'NŠA egzamino instrukcijų klausymas',
        explanation: 'Kiekvienas garso įrašas leidžiamas du kartus.',
      },
      {
        audioTextLt: 'Po egzamino rezultatai bus paskelbti internetu per dešimt darbo dienų. Sėkmės visiems kandidatams!',
        questionLt: 'Per kiek laiko bus paskelbti egzamino rezultatai?',
        questionEn: 'Within how many business days will the exam results be announced?',
        options: ['Per 10 darbo dienų', 'Tą pačią dieną', 'Per 30 dienų', 'Po 2 dienų'],
        correct: 'Per 10 darbo dienų',
        topic: 'Būsimasis laikas ir laiko terminai',
        explanation: 'Rezultatai skelbiami per dešimt (10) darbo dienų.',
      },
    ],
    writingPrompt: {
      title: 'NŠA A2 Egzamino rašymo užduotis (60–80 žodžių)',
      instructions:
        'Parašykite laišką draugui apie savo gyvenimą Lietuvoje ir ateities planus (60–80 žodžių).',
      bulletPoints: [
        'Pasisveikinkite ir parašykite, kiek laiko mokotės lietuvių kalbos.',
        'Papasakokite vieną įspūdį iš praeities (Būtasis kartinis laikas).',
        'Pasidalinkite ateities planais kitai vasarai arba metams (Būsimasis laikas).',
        'Panaudokite jungtukus (nes, todėl, bet) ir mandagiai atsisveikinkite.',
      ],
      minWords: 60,
      maxWords: 80,
    },
  },
];

export const LABASAPP_CURRICULUM: NsaModule[] = UNIT_BLUEPRINTS.map(buildUnitFromBlueprint);

/** Alias preserved for existing imports */
export const NSA_CURRICULUM_MODULES: NsaModule[] = LABASAPP_CURRICULUM;

export function getNsaModuleById(id: string): NsaModule | undefined {
  return LABASAPP_CURRICULUM.find((m) => m.id === id);
}

export function isNsaModuleUnlocked(
  moduleId: string,
  progressMap: Record<string, ModuleProgressRecord>
): boolean {
  const idx = LABASAPP_CURRICULUM.findIndex((m) => m.id === moduleId);
  if (idx <= 0) return true; // Unit 1 (mod-01) is always unlocked
  const prev = LABASAPP_CURRICULUM[idx - 1];
  const prevProgress = progressMap[prev.id];
  return Boolean(
    prevProgress &&
      (prevProgress.checkpointPassed === true ||
        prevProgress.passed === true ||
        prevProgress.checkpointBestScore >= prev.passThreshold)
  );
}

export function isNodeUnlocked(
  module: NsaModule,
  nodeIndex: number,
  progressMap: Record<string, ModuleProgressRecord>
): boolean {
  if (!isNsaModuleUnlocked(module.id, progressMap)) return false;
  if (nodeIndex <= 0) return true; // Node 1 of any unlocked unit is unlocked
  const completed = progressMap[module.id]?.completedNodes || [];
  const prevNode = module.nodes[nodeIndex - 1];
  return Boolean(prevNode && completed.includes(prevNode.id));
}
