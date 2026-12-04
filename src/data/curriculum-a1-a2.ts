export type CefrLevel = 'A1' | 'A2';

export type NsaExerciseType = 'typing' | 'case_match' | 'fill_blank' | 'reading';

export interface NsaReadingCard {
  kind: 'sign' | 'hours' | 'ad' | 'email' | 'notice';
  header: string;
  subHeader?: string;
  bodyLines: string[];
  footer?: string;
}

export interface NsaExercise {
  id: string;
  type: NsaExerciseType;
  promptLt: string;
  promptEn: string;
  sentenceWithBlank?: string;
  readingCard?: NsaReadingCard;
  options?: string[];
  correctAnswer: string;
  acceptedAnswers?: string[];
  strictDiacritics?: boolean;
  grammarTopic: string;
  hint?: string;
  explanation: string;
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
  passThreshold: number; // 80 for standard modules, 85 for mod-06 & mod-12
  isCheckpoint?: boolean;
  timedMinutes?: number;
  estimatedMinutes: number;
  xpReward: number;
  exercises: NsaExercise[];
}

export interface ModuleProgressRecord {
  moduleId: string;
  cefr: CefrLevel;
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
    .replace(/[.!?]+$/g, '')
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

export const NSA_CURRICULUM_MODULES: NsaModule[] = [
  // =========================================================================
  // PHASE 1 — A1 (BAZINĖ KATEGORIJA)
  // =========================================================================
  {
    id: 'mod-01',
    order: 1,
    cefr: 'A1',
    phaseLabel: 'Bazinė kategorija',
    titleLt: 'Pradžia ir pažintis',
    titleEn: 'First Steps & Introductions',
    subtitle: 'Alphabet, diacritics, tu/jūs, verb būti, Vardininkas',
    grammarFocus: ['Abėcėlė ir diakritikai', 'Tu / Jūs', 'Veiksmažodis būti', 'Vardininkas'],
    passThreshold: 80,
    estimatedMinutes: 10,
    xpReward: 40,
    exercises: [
      {
        id: 'm01-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą veiksmažodžio „būti“ formą.',
        promptEn: 'Choose the correct form of the verb "būti" (to be).',
        sentenceWithBlank: 'Laba diena! Aš ___ iš Lietuvos, o jūs?',
        options: ['esu', 'esi', 'yra', 'esame'],
        correctAnswer: 'esu',
        grammarTopic: 'Veiksmažodis būti (esamasis laikas)',
        explanation: 'Su įvardžiu „aš“ vartojama forma „esu“ (aš esu, tu esi, jis/ji yra, mes esame, jūs esate).',
      },
      {
        id: 'm01-e2',
        type: 'case_match',
        promptLt: 'Kuris sakinys yra mandagus kreipinys (Jūs) oficialioje situacijoje?',
        promptEn: 'Which sentence uses the polite formal register (Jūs) in an official setting?',
        options: [
          'Laba diena, kuo Jūs vardu?',
          'Labas, kuo tu vardu?',
          'Sveikas, kaip tau sekasi?',
          'Iki, susitiksime rytoj!',
        ],
        correctAnswer: 'Laba diena, kuo Jūs vardu?',
        grammarTopic: 'Mandagumo forma (tu vs. jūs)',
        explanation: 'Oficialiose situacijose ir su nepažįstamais suaugusiais vartojame „Laba diena“ ir „Jūs“.',
      },
      {
        id: 'm01-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su visais diakritiniais ženklais: „Thank you very much“.',
        promptEn: 'Type in standard Lithuanian with full diacritics: "Thank you very much".',
        correctAnswer: 'Ačiū labai',
        acceptedAnswers: ['Labai ačiū', 'Ačiū labai!'],
        strictDiacritics: true,
        grammarTopic: 'Diakritiniai ženklai (č, ū)',
        hint: 'Naudokite raides č ir ū.',
        explanation: 'Žodyje „ačiū“ būtinos raidės „č“ ir „ū“ — be jų rašyba laikoma klaidinga.',
      },
      {
        id: 'm01-e4',
        type: 'reading',
        promptLt: 'Perskaitykite pranešimą ir atsakykite: kas yra Aistė?',
        promptEn: 'Read the badge and answer: what is Aistė’s role?',
        readingCard: {
          kind: 'notice',
          header: 'VILNIAUS KALBŲ CENTRAS',
          subHeader: 'Registratūra • 1 aukštas',
          bodyLines: [
            'Vardas: Aistė Kazlauskienė',
            'Pareigos: Lietuvių kalbos mokytoja',
            'Kabinetas: Nr. 14',
          ],
          footer: 'Sveiki atvykę!',
        },
        options: [
          'Lietuvių kalbos mokytoja',
          'Studentė iš Kauno',
          'Gydytoja',
          'Vairuotoja',
        ],
        correctAnswer: 'Lietuvių kalbos mokytoja',
        grammarTopic: 'Vardininkas (profesijos ir tapatybė)',
        explanation: 'Kortelėje nurodyta: „Pareigos: Lietuvių kalbos mokytoja“ (Vardininkas — kas?).',
      },
    ],
  },

  {
    id: 'mod-02',
    order: 2,
    cefr: 'A1',
    phaseLabel: 'Bazinė kategorija',
    titleLt: 'Skaičiai, laikas ir rutina',
    titleEn: 'Numbers, Time & Daily Routine',
    subtitle: 'Numbers 0–1000, prices, telling time, Esamasis laikas, negation',
    grammarFocus: ['Skaičiai 0–1000', 'Laikas ir kainos', 'Esamasis laikas', 'Neiginys ne-'],
    passThreshold: 80,
    estimatedMinutes: 12,
    xpReward: 45,
    exercises: [
      {
        id: 'm02-e1',
        type: 'fill_blank',
        promptLt: 'Įrašykite teisingą esamojo laiko veiksmažodžio formą su neiginiu.',
        promptEn: 'Choose the correct negated Present Tense verb form.',
        sentenceWithBlank: 'Sekmadieniais aš ___ biure, nes ilsėjuosi namuose.',
        options: ['nedirbu', 'ne dirbu', 'nedirba', 'nedirbame'],
        correctAnswer: 'nedirbu',
        grammarTopic: 'Neiginys ne- su veiksmažodžiais',
        explanation: 'Lietuvių kalboje neiginys „ne-“ su veiksmažodžiais visada rašomas kartu: „nedirbu“.',
      },
      {
        id: 'm02-e2',
        type: 'reading',
        promptLt: 'Kurią valandą biblioteka užsidaro šeštadienį?',
        promptEn: 'What time does the library close on Saturday?',
        readingCard: {
          kind: 'hours',
          header: 'MIESTO BIBLIOTEKA',
          subHeader: 'Darbo laikas',
          bodyLines: [
            'I–V (Pirmadienis–Penktadienis): 09:00–19:00',
            'VI (Šeštadienis): 10:00–16:00',
            'VII (Sekmadienis): Nedirbame',
          ],
          footer: 'Pietų pertrauka: 13:00–13:30',
        },
        options: ['16:00 (šešioliktą valandą)', '19:00 (devynioliktą valandą)', '10:00 (dešimtą valandą)', 'Šeštadienį nedirba'],
        correctAnswer: '16:00 (šešioliktą valandą)',
        grammarTopic: 'Darbo laikas ir savaitės dienos',
        explanation: 'Romėniškas skaičius VI reiškia šeštadienį. Darbo laikas: 10:00–16:00.',
      },
      {
        id: 'm02-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „I work every day“.',
        promptEn: 'Type in standard Lithuanian: "I work every day".',
        correctAnswer: 'Aš dirbu kasdien',
        acceptedAnswers: ['Dirbu kasdien', 'Aš dirbu kiekvieną dieną', 'Dirbu kiekvieną dieną'],
        strictDiacritics: true,
        grammarTopic: 'Esamasis laikas (dirbti) ir laiko prieveiksmiai',
        hint: 'Pradėkite nuo „Aš dirbu...“ (nepamirškite „š“).',
        explanation: 'Veiksmažodis „dirbti“ esamajame laike: aš dirbu. „Kasdien“ arba „kiekvieną dieną“ reiškia „every day“.',
      },
      {
        id: 'm02-e4',
        type: 'case_match',
        promptLt: 'Kiek kainuoja bilietas, jei pardavėja sako: „Dvidešimt penki eurai“?',
        promptEn: 'How much is the ticket if the clerk says "Dvidešimt penki eurai"?',
        options: ['25 €', '52 €', '15 €', '205 €'],
        correctAnswer: '25 €',
        grammarTopic: 'Skaičiai ir kainos',
        explanation: '„Dvidešimt“ (20) + „penki“ (5) = 25 eurai.',
      },
    ],
  },

  {
    id: 'mod-03',
    order: 3,
    cefr: 'A1',
    phaseLabel: 'Bazinė kategorija',
    titleLt: 'Šeima ir būstas',
    titleEn: 'Family & Home',
    subtitle: 'Family, housing, Kilmininkas (possession/negation), Vietininkas',
    grammarFocus: ['Kilmininkas (ko?)', 'Neiginys neturiu + Kilmininkas', 'Vietininkas (kur?)'],
    passThreshold: 80,
    estimatedMinutes: 12,
    xpReward: 45,
    exercises: [
      {
        id: 'm03-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą linksnį po neiginio „neturiu“.',
        promptEn: 'Choose the correct case after the negation "neturiu" (I do not have).',
        sentenceWithBlank: 'Aš turiu seserį, bet neturiu ___.',
        options: ['brolio', 'brolis', 'brolį', 'broliui'],
        correctAnswer: 'brolio',
        grammarTopic: 'Kilmininkas po neiginio (neturiu + ko?)',
        explanation: 'Po neigiamo veiksmažodžio „neturiu“ visada vartojamas Kilmininkas (ko?): brolis -> brolio.',
      },
      {
        id: 'm03-e2',
        type: 'case_match',
        promptLt: 'Pasirinkite teisingą Vietininko (kur?) formą: „Mes gyvename ___“ (Vilnius).',
        promptEn: 'Choose the correct Locative (Vietininkas) form for "Vilnius".',
        options: ['Vilniuje', 'Vilniaus', 'Vilnių', 'Vilniumi'],
        correctAnswer: 'Vilniuje',
        grammarTopic: 'Vietininkas (kur? -e / -oje / -uje)',
        explanation: 'Daiktavardžiai su galūne „-ius“ Vietininke gauna galūnę „-uje“: Vilnius -> Vilniuje.',
      },
      {
        id: 'm03-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „My family lives in Kaunas“.',
        promptEn: 'Type in standard Lithuanian: "My family lives in Kaunas".',
        correctAnswer: 'Mano šeima gyvena Kaune',
        acceptedAnswers: ['Mano šeima gyvena Kaune.'],
        strictDiacritics: true,
        grammarTopic: 'Vietininkas (Kaune) ir šeimos žodynas',
        hint: 'Šeima (su „š“), Kaunas -> Kaune.',
        explanation: '„Šeima“ rašoma su „š“, o miesto pavadinimas „Kaunas“ Vietininke (kur?) tampa „Kaune“.',
      },
      {
        id: 'm03-e4',
        type: 'reading',
        promptLt: 'Perskaitykite skelbimą: kelintame aukšte yra butas?',
        promptEn: 'Read the rental ad: on which floor is the apartment?',
        readingCard: {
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
        options: ['Trečiame (3) aukšte', 'Antrame (2) aukšte', 'Pirmame (1) aukšte', 'Penktame (5) aukšte'],
        correctAnswer: 'Trečiame (3) aukšte',
        grammarTopic: 'Būsto skelbimų skaitymas ir Vietininkas',
        explanation: 'Skelbime aiškiai parašyta: „trečiame aukšte“ (2 kambarių butas, 3 aukštas).',
      },
    ],
  },

  {
    id: 'mod-04',
    order: 4,
    cefr: 'A1',
    phaseLabel: 'Bazinė kategorija',
    titleLt: 'Maistas, kavinė ir parduotuvė',
    titleEn: 'Food, Café & Shopping',
    subtitle: 'Ordering, Galininkas, partitive Kilmininkas, norėčiau',
    grammarFocus: ['Galininkas (ką?)', 'Dalinis Kilmininkas (norėčiau kavos)', 'Mandagus užsakymas'],
    passThreshold: 80,
    estimatedMinutes: 12,
    xpReward: 50,
    exercises: [
      {
        id: 'm04-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą linksnį užsakant gėrimą kavinėje.',
        promptEn: 'Choose the correct case when ordering an uncounted drink at a café.',
        sentenceWithBlank: 'Laba diena, norėčiau ___ su pienu, prašau.',
        options: ['kavos', 'kava', 'kavą', 'kavai'],
        correctAnswer: 'kavos',
        grammarTopic: 'Dalinis Kilmininkas su „norėčiau“',
        explanation: 'Su veiksmažodžiu „norėti / norėčiau“ ir medžiagomis ar gėrimais vartojamas Kilmininkas (ko?): norėčiau kavos, arbatos, vandens.',
      },
      {
        id: 'm04-e2',
        type: 'case_match',
        promptLt: 'Pasirinkite teisingą Galininko (ką?) formą: „Parduotuvėje perku šviežią ___“ (duona).',
        promptEn: 'Choose the correct Accusative (Galininkas) form for "duona" (bread).',
        options: ['duoną', 'duona', 'duonos', 'duonoje'],
        correctAnswer: 'duoną',
        grammarTopic: 'Galininkas (ką? -ą / -į / -ų / -ę)',
        explanation: 'Po veiksmažodžio „perku“ (ką?) moteriškos giminės „-a“ virsta nosine „-ą“: duona -> duoną.',
      },
      {
        id: 'm04-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „I would like tea, please“.',
        promptEn: 'Type in standard Lithuanian: "I would like tea, please".',
        correctAnswer: 'Norėčiau arbatos, prašau',
        acceptedAnswers: ['Norėčiau arbatos prašau', 'Aš norėčiau arbatos, prašau'],
        strictDiacritics: true,
        grammarTopic: 'Mandagus prašymas (norėčiau + Kilmininkas)',
        hint: 'Nepamirškite „ė“, „č“ ir „š“ raidžių.',
        explanation: '„Norėčiau“ reikalauja Kilmininko („arbatos“), o „prašau“ rašoma su „š“.',
      },
      {
        id: 'm04-e4',
        type: 'reading',
        promptLt: 'Kiek kainuoja dienos pietūs be deserto?',
        promptEn: 'How much is the daily lunch special without dessert?',
        readingCard: {
          kind: 'notice',
          header: 'KAVINĖ „RŪTA“ — DIENOS PIETŪS',
          subHeader: '11:30–14:30',
          bodyLines: [
            'Šaltibarščiai su bulvėmis — 4,50 €',
            'Karštas patiekalas + sriuba — 7,90 €',
            'Obuolių pyragas — 2,80 €',
          ],
          footer: 'Galima atsiskaityti kortele ir grynaisiais.',
        },
        options: ['7,90 €', '4,50 €', '10,70 €', '2,80 €'],
        correctAnswer: '7,90 €',
        grammarTopic: 'Meniu supratimas ir kainos',
        explanation: 'Karštas patiekalas su sriuba (dienos pietūs) kainuoja 7,90 €.',
      },
    ],
  },

  {
    id: 'mod-05',
    order: 5,
    cefr: 'A1',
    phaseLabel: 'Bazinė kategorija',
    titleLt: 'Miestas ir transportas',
    titleEn: 'City & Transport',
    subtitle: 'Directions, schedules, Įnagininkas for transport, į/iš/prie/ant',
    grammarFocus: ['Įnagininkas (kuo? autobusu)', 'Prielinksniai į, iš, prie, ant', 'Kryptys mieste'],
    passThreshold: 80,
    estimatedMinutes: 12,
    xpReward: 50,
    exercises: [
      {
        id: 'm05-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą Įnagininko (kuo?) formą transportui nusakyti.',
        promptEn: 'Choose the correct Instrumental (Įnagininkas) form for transport.',
        sentenceWithBlank: 'Į darbą aš dažniausiai važiuoju ___.',
        options: ['autobusu', 'autobusas', 'autobusą', 'autobuse'],
        correctAnswer: 'autobusu',
        grammarTopic: 'Įnagininkas su transporto priemonėmis',
        explanation: 'Transporto priemonė, kuria važiuojame, visada eina Įnagininku (kuo?): autobusas -> autobusu, traukiniu, dviračiu.',
      },
      {
        id: 'm05-e2',
        type: 'case_match',
        promptLt: 'Kuris prielinksnis ir linksnis teisingai nusako kryptį „to the station“?',
        promptEn: 'Which preposition + case correctly means "to the station"?',
        options: ['į stotį', 'iš stotį', 'į stotyje', 'prie stotį'],
        correctAnswer: 'į stotį',
        grammarTopic: 'Prielinksnis „į“ + Galininkas',
        explanation: 'Prielinksnis „į“ (kryptis į vidų / link vietos) visada reikalauja Galininko: stotis -> į stotį.',
      },
      {
        id: 'm05-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „Where is the bus stop?“.',
        promptEn: 'Type in standard Lithuanian: "Where is the bus stop?".',
        correctAnswer: 'Kur yra stotelė?',
        acceptedAnswers: ['Kur yra stotelė', 'Kur yra autobuso stotelė?', 'Kur yra autobuso stotelė'],
        strictDiacritics: true,
        grammarTopic: 'Kryptys mieste ir diakritikas „ė“',
        hint: '„Stotelė“ baigiasi raide „ė“.',
        explanation: 'Daiktavardis „stotelė“ rašomas su „ė“ galūnėje.',
      },
      {
        id: 'm05-e4',
        type: 'reading',
        promptLt: 'Iš kurios platformos išvyksta traukinys į Kauną?',
        promptEn: 'From which platform does the train to Kaunas depart?',
        readingCard: {
          kind: 'sign',
          header: 'VILNIAUS GELEŽINKELIO STOTIS',
          subHeader: 'Išvykimai • Tvarkaraštis',
          bodyLines: [
            '14:15 • Vilnius – Kaunas • 3 kelias (greitasis)',
            '14:40 • Vilnius – Trakai • 1 kelias',
            '15:05 • Vilnius – Klaipėda • 2 kelias',
          ],
          footer: 'Bilietus prašome įsigyti iš anksto.',
        },
        options: ['Iš 3 kelio (platformos)', 'Iš 1 kelio (platformos)', 'Iš 2 kelio (platformos)', 'Traukinys atšauktas'],
        correctAnswer: 'Iš 3 kelio (platformos)',
        grammarTopic: 'Tvarkaraščio skaitymas',
        explanation: 'Greitasis traukinys „Vilnius – Kaunas“ 14:15 išvyksta iš 3 kelio.',
      },
    ],
  },

  {
    id: 'mod-06',
    order: 6,
    cefr: 'A1',
    phaseLabel: 'A1 Patikra (Checkpoint)',
    titleLt: 'Darbas, laisvalaikis ir A1 patikra',
    titleEn: 'Work, Hobbies & A1 Checkpoint',
    subtitle: 'Work, free time, Naudininkas, modal verbs, A1 Mock (>= 85% to unlock A2)',
    grammarFocus: ['Naudininkas (kam?)', 'Modaliniai veiksmažodžiai', 'A1 visų linksnių patikra'],
    passThreshold: 85,
    isCheckpoint: true,
    estimatedMinutes: 15,
    xpReward: 75,
    exercises: [
      {
        id: 'm06-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą Naudininko formą: „___ labai patinka sportuoti“.',
        promptEn: 'Choose the correct Dative (Naudininkas) pronoun for "I really like...".',
        sentenceWithBlank: '___ labai patinka važiuoti dviračiu parke.',
        options: ['Man', 'Aš', 'Mane', 'Manimi'],
        correctAnswer: 'Man',
        grammarTopic: 'Naudininkas su veiksmažodžiu „patinka“',
        explanation: 'Su „patinka“ visada vartojamas Naudininkas (kam?): man patinka, tau patinka, jam/jai patinka.',
      },
      {
        id: 'm06-e2',
        type: 'case_match',
        promptLt: 'Kuris sakinys yra gramatiškai teisingas bendrinėje lietuvių kalboje?',
        promptEn: 'Which sentence is grammatically accurate in standard Lithuanian?',
        options: [
          'Laisvalaikiu mėgstu skaityti knygas ir gerti kavą.',
          'Laisvalaikiu mėgstu skaityti knygos ir gerti kava.',
          'Laisvalaikiu mėgsta skaityti knygą aš.',
          'Laisvalaikiu aš nemėgstu knygas.',
        ],
        correctAnswer: 'Laisvalaikiu mėgstu skaityti knygas ir gerti kavą.',
        grammarTopic: 'Galininkas po teigiamo veiksmažodžio',
        explanation: 'Po teigiamų veiksmažodžių „skaityti“ ir „gerti“ vartojamas Galininkas: knygas, kavą.',
      },
      {
        id: 'm06-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „I can speak a little Lithuanian“.',
        promptEn: 'Type in standard Lithuanian: "I can speak a little Lithuanian".',
        correctAnswer: 'Aš galiu šiek tiek kalbėti lietuviškai',
        acceptedAnswers: [
          'Galiu šiek tiek kalbėti lietuviškai',
          'Aš moku šiek tiek kalbėti lietuviškai',
          'Aš šiek tiek kalbu lietuviškai',
        ],
        strictDiacritics: true,
        grammarTopic: 'Modalinis veiksmažodis „galėti“ + bendratis',
        hint: 'Naudokite „šiek tiek“, „kalbėti“, „lietuviškai“.',
        explanation: 'Po modalinio veiksmažodžio „galiu“ vartojama bendratis „kalbėti“ (su „ė“), o „šiek tiek“ ir „lietuviškai“ rašomi su „š“.',
      },
      {
        id: 'm06-e4',
        type: 'reading',
        promptLt: 'Perskaitykite el. laišką: kodėl Tomas negali ateiti penktadienį?',
        promptEn: 'Read the email: why can’t Tomas come on Friday?',
        readingCard: {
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
        options: [
          'Nes jis dirba iki 20 valandos',
          'Nes jis išvyksta į Klaipėdą',
          'Nes jis serga',
          'Nes kavinė uždaryta',
        ],
        correctAnswer: 'Nes jis dirba iki 20 valandos',
        grammarTopic: 'A1 Skaitymo suvokimas (el. laiškas)',
        explanation: 'Laiške Tomas rašo: „Penktadienį vakare negaliu susitikti, nes dirbu iki 20 valandos.“',
      },
      {
        id: 'm06-e5',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą formą A1 patikrai užbaigti.',
        promptEn: 'Select the correct form to complete the A1 checkpoint.',
        sentenceWithBlank: 'Sekmadienį mes važiuojame ___ į Trakus.',
        options: ['traukiniu', 'traukinys', 'traukinį', 'traukinyje'],
        correctAnswer: 'traukiniu',
        grammarTopic: 'Įnagininkas (transportas)',
        explanation: 'Transporto priemonė: traukinys -> traukiniu (Įnagininkas, kuo?).',
      },
    ],
  },

  // =========================================================================
  // PHASE 2 — A2 (I KATEGORIJA)
  // =========================================================================
  {
    id: 'mod-07',
    order: 7,
    cefr: 'A2',
    phaseLabel: 'I kategorija',
    titleLt: 'Praeitis ir pasakojimai',
    titleEn: 'The Past & Stories',
    subtitle: 'Būtasis kartinis laikas, past time markers (vakar, praeitą savaitę)',
    grammarFocus: ['Būtasis kartinis laikas (-au / -iau)', 'Praeities laiko žymekliai', 'Pasakojimo nuoseklumas'],
    passThreshold: 80,
    estimatedMinutes: 14,
    xpReward: 55,
    exercises: [
      {
        id: 'm07-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą būtojo kartinio laiko formą.',
        promptEn: 'Choose the correct Past Simple (Būtasis kartinis) verb form.',
        sentenceWithBlank: 'Vakar vakare mes ___ labai įdomų lietuvišką filmą.',
        options: ['žiūrėjome', 'žiūrime', 'žiūrėsime', 'žiūrėjo'],
        correctAnswer: 'žiūrėjome',
        grammarTopic: 'Būtasis kartinis laikas (mes -ome / -ėme)',
        explanation: 'Laiko žymeklis „vakar“ nurodo praeitį. Veiksmažodis „žiūrėti“ -> mes žiūrėjome.',
      },
      {
        id: 'm07-e2',
        type: 'case_match',
        promptLt: 'Kuri forma yra teisingas veiksmažodžio „eiti“ būtasis kartinis laikas (aš)?',
        promptEn: 'Which is the correct 1st-person singular Past Simple of "eiti" (to go)?',
        options: ['ėjau', 'einu', 'eisiu', 'ėjo'],
        correctAnswer: 'ėjau',
        grammarTopic: 'Netaisyklingi būtojo laiko kamienai (eiti -> ėjau)',
        explanation: 'Veiksmažodis „eiti“ būtajame kartiniame laike: aš ėjau, tu ėjai, jis/ji ėjo.',
      },
      {
        id: 'm07-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „Yesterday I was in Vilnius“.',
        promptEn: 'Type in standard Lithuanian: "Yesterday I was in Vilnius".',
        correctAnswer: 'Vakar aš buvau Vilniuje',
        acceptedAnswers: ['Vakar buvau Vilniuje', 'Aš vakar buvau Vilniuje'],
        strictDiacritics: true,
        grammarTopic: 'Būti būtajame laike (buvau) + Vietininkas',
        hint: 'Naudokite „buvau“ ir „Vilniuje“.',
        explanation: '„Būti“ būtasis kartinis laikas: aš buvau. „Vilnius“ Vietininke: Vilniuje.',
      },
      {
        id: 'm07-e4',
        type: 'reading',
        promptLt: 'Ką Lina veikė praeitą savaitgalį?',
        promptEn: 'What did Lina do last weekend?',
        readingCard: {
          kind: 'email',
          header: 'Tema: Mano savaitgalis',
          subHeader: 'Nuo: lina@pastas.lt',
          bodyLines: [
            'Labas! Praeitą savaitgalį su draugais važiavome prie jūros į Palangą.',
            'Šeštadienį vaikščiojome po parką ir valgėme žuvį, o sekmadienį grįžome į Kauną.',
            'Buvo šalta, bet labai smagu!',
          ],
        },
        options: [
          'Važiavo prie jūros į Palangą su draugais',
          'Dirbo visą savaitgalį biure',
          'Lankėsi teatre Vilniuje',
          'Likosi namuose dėl lietaus',
        ],
        correctAnswer: 'Važiavo prie jūros į Palangą su draugais',
        grammarTopic: 'A2 Praeities pasakojimo suvokimas',
        explanation: 'Tekste aiškiai rašoma: „Praeitą savaitgalį su draugais važiavome prie jūros į Palangą.“',
      },
    ],
  },

  {
    id: 'mod-08',
    order: 8,
    cefr: 'A2',
    phaseLabel: 'I kategorija',
    titleLt: 'Ateities planai ir kelionės',
    titleEn: 'Future Plans & Travel',
    subtitle: 'Būsimasis laikas (-siu), conditional norėčiau/galėčiau, weather & hotels',
    grammarFocus: ['Būsimasis laikas (-siu/-si/-s)', 'Tariamoji nuosaka (-čiau)', 'Kelionės ir orai'],
    passThreshold: 80,
    estimatedMinutes: 14,
    xpReward: 55,
    exercises: [
      {
        id: 'm08-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą būsimojo laiko formą.',
        promptEn: 'Choose the correct Future Tense (Būsimasis laikas) form.',
        sentenceWithBlank: 'Kitą vasarą aš ___ į Nidą ir ilsėsiuosi prie jūros.',
        options: ['važiuosiu', 'važiavau', 'važiuoju', 'važiuočiau'],
        correctAnswer: 'važiuosiu',
        grammarTopic: 'Būsimasis laikas (bendraties kamienas + -siu)',
        explanation: '„Kitą vasarą“ nurodo ateitį: važiuoti -> aš važiuosiu.',
      },
      {
        id: 'm08-e2',
        type: 'case_match',
        promptLt: 'Kuris sakinys mandagiai klausia viešbutyje naudojant tariamąją nuosaką?',
        promptEn: 'Which sentence politely asks at a hotel using the conditional mood?',
        options: [
          'Ar galėčiau rezervuoti dvivietį kambarį dviem naktims?',
          'Duok man kambarį dabar!',
          'Aš rezervavau kambarį vakar.',
          'Ar tu gali duoti raktą?',
        ],
        correctAnswer: 'Ar galėčiau rezervuoti dvivietį kambarį dviem naktims?',
        grammarTopic: 'Tariamoji nuosaka (galėčiau, norėčiau)',
        explanation: '„Ar galėčiau...“ yra mandagiausia tariamosios nuosakos forma oficialiam prašymui.',
      },
      {
        id: 'm08-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „Tomorrow it will rain“.',
        promptEn: 'Type in standard Lithuanian: "Tomorrow it will rain".',
        correctAnswer: 'Rytoj lis',
        acceptedAnswers: ['Rytoj lis lietus', 'Rytoj bus lietus'],
        strictDiacritics: true,
        grammarTopic: 'Būsimasis laikas (orai: lyti -> lis)',
        hint: 'Veiksmažodis „lyti“ būsimajame laike -> „lis“.',
        explanation: '„Lyti“ (to rain) 3-iojo asmens būsimajame laike sutrumpėja į „lis“.',
      },
      {
        id: 'm08-e4',
        type: 'reading',
        promptLt: 'Ar pusryčiai įskaičiuoti į viešbučio kainą?',
        promptEn: 'Is breakfast included in the hotel reservation?',
        readingCard: {
          kind: 'notice',
          header: 'VIEŠBUTIS „GINTARAS“ — REZERVACIJA',
          subHeader: 'Atvykimas: rugpjūčio 12 d. (nuo 15:00)',
          bodyLines: [
            'Kambarys: Dvivietis su vaizdu į kiemą (2 naktys)',
            'Pusryčiai: Įskaičiuoti (07:30–10:00)',
            'Išvykimas: iki 12:00 val.',
          ],
          footer: 'Nemokamas bevielis internetas (Wi-Fi).',
        },
        options: ['Taip, nuo 07:30 iki 10:00', 'Ne, reikia mokėti papildomai', 'Tik savaitgaliais', 'Informacija nenurodyta'],
        correctAnswer: 'Taip, nuo 07:30 iki 10:00',
        grammarTopic: 'Kelionių dokumentų skaitymas',
        explanation: 'Rezervacijoje nurodyta: „Pusryčiai: Įskaičiuoti (07:30–10:00)“.',
      },
    ],
  },

  {
    id: 'mod-09',
    order: 9,
    cefr: 'A2',
    phaseLabel: 'I kategorija',
    titleLt: 'Sveikata ir vaistinė',
    titleEn: 'Health & Pharmacy',
    subtitle: 'Body parts, Man skauda + Galininkas, polite Imperative (-kite)',
    grammarFocus: ['Man skauda + Galininkas', 'Liepiamoji nuosaka (-kite)', 'Vaistinė ir gydytojas'],
    passThreshold: 80,
    estimatedMinutes: 14,
    xpReward: 55,
    exercises: [
      {
        id: 'm09-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą linksnį po posakio „Man skauda“.',
        promptEn: 'Choose the correct case after "Man skauda" (My ... hurts).',
        sentenceWithBlank: 'Atsiprašau, negaliu ateiti — man labai skauda ___.',
        options: ['galvą', 'galva', 'galvos', 'galvoje'],
        correctAnswer: 'galvą',
        grammarTopic: 'Man skauda + Galininkas (ką?)',
        explanation: 'Konstrukcija „Man skauda“ reikalauja Galininko (ką?): galva -> galvą, gerklė -> gerklę, nugarą.',
      },
      {
        id: 'm09-e2',
        type: 'case_match',
        promptLt: 'Kuri yra mandagi liepiamosios nuosakos (Jūs) forma vaistinėje?',
        promptEn: 'Which is the polite formal Imperative (Liepiamoji nuosaka) form?',
        options: [
          'Gerkite daug šilto vandens ir ilsėkitės.',
          'Gerk vandens dabar!',
          'Jūs geriate vandenį.',
          'Gėrėte vandenį.',
        ],
        correctAnswer: 'Gerkite daug šilto vandens ir ilsėkitės.',
        grammarTopic: 'Liepiamoji nuosaka (-kite / -kitės)',
        explanation: 'Mandagiai liepiamajai nuosakai (Jūs) prie bendraties kamieno pridedame „-kite“ (sangrąžiniams „-kitės“).',
      },
      {
        id: 'm09-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „My throat hurts“.',
        promptEn: 'Type in standard Lithuanian: "My throat hurts".',
        correctAnswer: 'Man skauda gerklę',
        acceptedAnswers: ['Man skauda gerklę.'],
        strictDiacritics: true,
        grammarTopic: 'Man skauda + Galininkas (gerklė -> gerklę)',
        hint: '„Gerklė“ Galininke baigiasi nosine „ę“.',
        explanation: 'Daiktavardis „gerklė“ Galininke tampa „gerklę“ (su nosine „ę“).',
      },
      {
        id: 'm09-e4',
        type: 'reading',
        promptLt: 'Kaip reikia vartoti šiuos vaistus?',
        promptEn: 'How should this medication be taken according to the label?',
        readingCard: {
          kind: 'notice',
          header: 'VAISTINĖS INSTRUKCIJA',
          subHeader: 'Tabletės nuo peršalimo',
          bodyLines: [
            'Vartoti po 1 tabletę 2 kartus per dieną po valgio.',
            'Užsigerti stikline vandens.',
            'Nevartoti ilgiau nei 5 dienas be gydytojo konsultacijos.',
          ],
        },
        options: [
          'Po 1 tabletę du kartus per dieną po valgio',
          'Po 2 tabletes prieš miegą nevalgius',
          'Tik vieną kartą per savaitę',
          'Ištirpinti karštoje kavoje',
        ],
        correctAnswer: 'Po 1 tabletę du kartus per dieną po valgio',
        grammarTopic: 'Instrukcijų skaitymas (sveikata)',
        explanation: 'Nurodyta: „po 1 tabletę 2 kartus per dieną po valgio“.',
      },
    ],
  },

  {
    id: 'mod-10',
    order: 10,
    cefr: 'A2',
    phaseLabel: 'I kategorija',
    titleLt: 'Paslaugos ir oficialūs reikalai',
    titleEn: 'Services & Official Matters',
    subtitle: 'Bank, post office, municipality, reflexive verbs (-si/-is), plural cases',
    grammarFocus: ['Sangrąžiniai veiksmažodžiai (-si/-is)', 'Daugiskaitos linksniai', 'Oficialūs prašymai'],
    passThreshold: 80,
    estimatedMinutes: 15,
    xpReward: 60,
    exercises: [
      {
        id: 'm10-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą sangrąžinio veiksmažodžio formą su priešdėliu.',
        promptEn: 'Choose the correct reflexive verb form with a prefix.',
        sentenceWithBlank: 'Aš noriu ___ pas šeimos gydytoją internetu.',
        options: ['užsiregistruoti', 'užregistruotisi', 'registruotisi', 'užsiregistruoja'],
        correctAnswer: 'užsiregistruoti',
        grammarTopic: 'Sangrąžinė dalelytė „-si-“ tarp priešdėlio ir šaknies',
        explanation: 'Kai sangrąžinis veiksmažodis turi priešdėlį (už-, pa-, at-, ne-), dalelytė „-si-“ persikelia tarp priešdėlio ir šaknies: už-si-registruoti.',
      },
      {
        id: 'm10-e2',
        type: 'case_match',
        promptLt: 'Pasirinkite teisingą daugiskaitos Kilmininko (ko?) formą: „Man reikia šių ___“ (dokumentas).',
        promptEn: 'Choose the correct plural Genitive (daugiskaitos Kilmininkas) of "dokumentas".',
        options: ['dokumentų', 'dokumentai', 'dokumentus', 'dokumentams'],
        correctAnswer: 'dokumentų',
        grammarTopic: 'Daugiskaitos Kilmininkas (-ų)',
        explanation: 'Daugiskaitos Kilmininko galūnė visada baigiasi nosine „-ų“: dokumentas -> dokumentų.',
      },
      {
        id: 'm10-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „I want to open a bank account“.',
        promptEn: 'Type in standard Lithuanian: "I want to open a bank account".',
        correctAnswer: 'Noriu atsidaryti banko sąskaitą',
        acceptedAnswers: [
          'Aš noriu atsidaryti banko sąskaitą',
          'Norėčiau atsidaryti banko sąskaitą',
        ],
        strictDiacritics: true,
        grammarTopic: 'Sangrąžinis veiksmažodis (atsidaryti) + Galininkas (sąskaitą)',
        hint: '„Sąskaitą“ turi dvi nosines „ą“!',
        explanation: '„Atsidaryti“ (at-si-daryti) ir „sąskaitą“ (Galininkas su dviem „ą“).',
      },
      {
        id: 'm10-e4',
        type: 'reading',
        promptLt: 'Ką reikia atsinešti atsiimant siuntą pašte?',
        promptEn: 'What must you bring to pick up a parcel at the post office?',
        readingCard: {
          kind: 'notice',
          header: 'LIETUVOS PAŠTAS — PRANEŠIMAS',
          subHeader: 'Siunta Nr. LT849201',
          bodyLines: [
            'Jūsų siunta atvyko į Centrinį pašto skyrių.',
            'Atsiimdami pateikite asmens tapatybės dokumentą (pasą arba kortelę).',
            'Siunta saugoma 14 kalendorinių dienų.',
          ],
        },
        options: [
          'Asmens tapatybės dokumentą (pasą arba ID kortelę)',
          'Tik banko kortelę',
          'Nuomos sutartį',
          'Nieko nereikia',
        ],
        correctAnswer: 'Asmens tapatybės dokumentą (pasą arba ID kortelę)',
        grammarTopic: 'Oficialių pranešimų supratimas',
        explanation: 'Pranešime aiškiai nurodyta: „pateikite asmens tapatybės dokumentą (pasą arba kortelę)“.',
      },
    ],
  },

  {
    id: 'mod-11',
    order: 11,
    cefr: 'A2',
    phaseLabel: 'I kategorija',
    titleLt: 'Nuomonė, lyginimas ir laiškai',
    titleEn: 'Opinions, Comparisons & Letters',
    subtitle: 'Comparative/superlative adjectives, nes/todėl/bet/kad/kai, 60–80 word letters',
    grammarFocus: ['Būdvardžių laipsniai (-esnis / -iausias)', 'Jungtukai nes, todėl, bet, kad, kai', 'A2 laiško struktūra'],
    passThreshold: 80,
    estimatedMinutes: 15,
    xpReward: 60,
    exercises: [
      {
        id: 'm11-e1',
        type: 'fill_blank',
        promptLt: 'Pasirinkite tinkamą jungtuką priežasčiai ir pasekmei sujungti.',
        promptEn: 'Choose the right connector to express cause and result.',
        sentenceWithBlank: 'Šiandien labai lijo, ___ mes nusprendėme likti namuose.',
        options: ['todėl', 'nes', 'kad', 'nors'],
        correctAnswer: 'todėl',
        grammarTopic: 'Jungtukai „nes“ (priežastis) vs. „todėl“ (pasekmė)',
        explanation: '„Todėl“ (therefore/so) jungia pasekmę, o „nes“ (because) įveda priežastį.',
      },
      {
        id: 'm11-e2',
        type: 'case_match',
        promptLt: 'Pasirinkite teisingą aukštesniojo laipsnio būdvardį: „Vilnius yra ___ už Kauną“ (didelis).',
        promptEn: 'Choose the correct comparative adjective for "didelis" (big).',
        options: ['didesnis', 'didžiausias', 'dideli', 'didelė'],
        correctAnswer: 'didesnis',
        grammarTopic: 'Aukštesnysis laipsnis (-esnis / -esnė) + už',
        explanation: 'Aukštesnysis laipsnis sudaromas su priesaga „-esnis“: didelis -> didesnis (už + Galininkas).',
      },
      {
        id: 'm11-e3',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su diakritikais: „In my opinion, this book is better“.',
        promptEn: 'Type in standard Lithuanian: "In my opinion, this book is better".',
        correctAnswer: 'Mano nuomone, ši knyga yra geresnė',
        acceptedAnswers: ['Mano nuomone ši knyga yra geresnė', 'Manau, kad ši knyga yra geresnė'],
        strictDiacritics: true,
        grammarTopic: 'Nuomonės reiškimas ir aukštesnysis laipsnis',
        hint: '„Ši“ (su „š“), „geresnė“ (moteriška giminė su „ė“).',
        explanation: '„Knyga“ yra moteriškos giminės, todėl būdvardis dera: „geresnė“.',
      },
      {
        id: 'm11-e4',
        type: 'reading',
        promptLt: 'Kodėl Darius rekomenduoja naują sporto klubą?',
        promptEn: 'Why does Darius recommend the new gym?',
        readingCard: {
          kind: 'email',
          header: 'Tema: Naujas sporto klubas',
          subHeader: 'Nuo: darius@pastas.lt',
          bodyLines: [
            'Sveika, Egle!',
            'Noriu pasidalinti, kad pradėjau lankyti naują sporto klubą prie darbo.',
            'Jis yra modernesnis ir švaresnis už senąjį, o narystė netgi pigesnė.',
            'Jei nori, kitą savaitę galime nueiti kartu!',
          ],
          footer: 'Linkėjimai, Darius',
        },
        options: [
          'Jis modernesnis, švaresnis ir pigesnis už senąjį',
          'Jis dirba tik savaitgaliais',
          'Ten yra nemokama kava',
          'Jis yra toli už miesto',
        ],
        correctAnswer: 'Jis modernesnis, švaresnis ir pigesnis už senąjį',
        grammarTopic: 'A2 laiško skaitymas ir lyginimas',
        explanation: 'Laiške išvardinti trys aukštesniojo laipsnio būdvardžiai: modernesnis, švaresnis, pigesnis.',
      },
    ],
  },

  {
    id: 'mod-12',
    order: 12,
    cefr: 'A2',
    phaseLabel: 'NŠA Egzamino Simuliacija',
    titleLt: 'NŠA egzamino simuliacija',
    titleEn: 'NŠA A1–A2 Mock Exam',
    subtitle: 'Full timed A1–A2 exam simulation (>= 85% to earn NŠA Readiness badge)',
    grammarFocus: ['Visi 7 linksniai', '3 laikai + nuosakos', 'Skaitymas ir rašyba su diakritikais'],
    passThreshold: 85,
    isCheckpoint: true,
    timedMinutes: 15,
    estimatedMinutes: 15,
    xpReward: 120,
    exercises: [
      {
        id: 'm12-e1',
        type: 'reading',
        promptLt: 'Perskaitykite savivaldybės skelbimą: iki kada reikia pateikti prašymą?',
        promptEn: 'Read the municipal notice: by when must the application be submitted?',
        readingCard: {
          kind: 'notice',
          header: 'VILNIAUS MIESTO SAVIVALDYBĖ',
          subHeader: 'Informacija gyventojams',
          bodyLines: [
            'Registracija į nemokamus lietuvių kalbos kursus vyksta iki spalio 20 d.',
            'Prašymus galima pateikti internetu arba Klientų aptarnavimo skyriuje.',
            'Vietų skaičius ribotas.',
          ],
          footer: 'Daugiau informacijos: www.vilnius.lt',
        },
        options: ['Iki spalio 20 d.', 'Iki lapkričio 1 d.', 'Tik internetu sekmadieniais', 'Registracija jau baigėsi'],
        correctAnswer: 'Iki spalio 20 d.',
        grammarTopic: 'NŠA Skaitymo užduotis (oficiali informacija)',
        explanation: 'Skelbime aiškiai nurodytas terminas: „iki spalio 20 d.“.',
      },
      {
        id: 'm12-e2',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą linksnį ir veiksmažodžio derinimą.',
        promptEn: 'Choose the grammatically accurate case after negation.',
        sentenceWithBlank: 'Vakar parduotuvėje nebuvo šviežio ___, todėl nusipirkau sūrio.',
        options: ['pieno', 'pienas', 'pieną', 'piene'],
        correctAnswer: 'pieno',
        grammarTopic: 'Kilmininkas po neiginio „nebuvo“',
        explanation: 'Po „nebuvo“ (nėra / nebuvo / nebus) visada vartojamas Kilmininkas: pienas -> pieno.',
      },
      {
        id: 'm12-e3',
        type: 'fill_blank',
        promptLt: 'Pasirinkite teisingą būsimojo laiko sangrąžinę formą.',
        promptEn: 'Choose the correct Future Tense reflexive verb.',
        sentenceWithBlank: 'Rytoj ryte aš ___ anksti, nes turiu egzaminą.',
        options: ['atsikelsiu', 'atsikėliau', 'atsikeliu', 'kelsiu'],
        correctAnswer: 'atsikelsiu',
        grammarTopic: 'Sangrąžinis veiksmažodis būsimajame laike',
        explanation: '„Rytoj“ -> būsimasis laikas: atsikelti -> aš atsikelsiu.',
      },
      {
        id: 'm12-e4',
        type: 'typing',
        promptLt: 'Parašykite lietuviškai su visais diakritikais: „I have been learning Lithuanian for one year“ (Aš mokausi lietuvių kalbos vienus metus).',
        promptEn: 'Type in standard Lithuanian with full diacritics: "I am learning the Lithuanian language".',
        correctAnswer: 'Aš mokausi lietuvių kalbos',
        acceptedAnswers: [
          'Mokausi lietuvių kalbos',
          'Aš mokausi lietuvių kalbos vienus metus',
        ],
        strictDiacritics: true,
        grammarTopic: 'Sangrąžinis „mokytis“ + Kilmininkas (lietuvių kalbos)',
        hint: '„Lietuvių“ rašoma su nosine „ų“.',
        explanation: 'Veiksmažodis „mokytis“ (aš mokausi) reikalauja Kilmininko: „lietuvių kalbos“.',
      },
      {
        id: 'm12-e5',
        type: 'case_match',
        promptLt: 'Kuris sakinys yra visiškai teisingas NŠA A2 egzaminui?',
        promptEn: 'Which sentence is completely accurate for the NŠA A2 exam?',
        options: [
          'Praeitą mėnesį lankiausi muziejuje, nes norėjau geriau pažinti Lietuvos istoriją.',
          'Praeitą mėnesį lankiau muziejus, todėl norėjau pažinti Lietuvos istorija.',
          'Praeitą mėnesį lankysiuosi muziejuje, nes noriu vakar.',
          'Praeitą mėnesį man skauda muziejuje.',
        ],
        correctAnswer: 'Praeitą mėnesį lankiausi muziejuje, nes norėjau geriau pažinti Lietuvos istoriją.',
        grammarTopic: 'NŠA A2 kompleksinė gramatikos patikra',
        explanation: 'Teisingai suderintas būtasis kartinis laikas (lankiausi, norėjau), Vietininkas (muziejuje), jungtukas (nes) ir Galininkas (istoriją).',
      },
    ],
  },
];

export function getNsaModuleById(id: string): NsaModule | undefined {
  return NSA_CURRICULUM_MODULES.find((m) => m.id === id);
}

export function isNsaModuleUnlocked(
  moduleId: string,
  progressMap: Record<string, ModuleProgressRecord>
): boolean {
  const idx = NSA_CURRICULUM_MODULES.findIndex((m) => m.id === moduleId);
  if (idx <= 0) return true; // mod-01 is always unlocked
  const prev = NSA_CURRICULUM_MODULES[idx - 1];
  const prevProgress = progressMap[prev.id];
  return Boolean(prevProgress && prevProgress.bestScore >= prev.passThreshold);
}
