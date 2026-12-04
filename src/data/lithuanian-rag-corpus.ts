export type RagCefrLevel = 'A1' | 'A2';

export type RagCategory =
  | 'grammar'
  | 'case_table'
  | 'verb_conjugation'
  | 'nsa_rubric'
  | 'vocab';

export interface RagKnowledgeChunk {
  id: string;
  cefr: RagCefrLevel;
  moduleId: string;
  category: RagCategory;
  title: string;
  content: string;
}

export const LITHUANIAN_RAG_CORPUS: RagKnowledgeChunk[] = [
  // =========================================================================
  // 1. COMPLETE 7-CASE REFERENCE TABLES (SINGULAR & PLURAL)
  // =========================================================================
  {
    id: 'case-table-masculine-singular',
    cefr: 'A1',
    moduleId: 'mod-01',
    category: 'case_table',
    title: 'Vyriškosios giminės daiktavardžių linksniavimas (Vienaskaita — 7 linksniai)',
    content: `Singular masculine noun declension across all 7 Lithuanian cases:
1. Vardininkas (Kas?): -as (draugas), -is (brolis), -ys (kambarys), -ius (Vilnius), -us (sūnus).
2. Kilmininkas (Ko?): -o (draugo), -io (brolio, kambario), -iaus (Vilniaus), -aus (sūnaus).
3. Naudininkas (Kam?): -ui (draugui), -iui (broliui, kambariui, Vilniui), -ui (sūnui).
4. Galininkas (Ką?): -ą (draugą), -į (brolį, kambarį), -ių (Vilnių), -ų (sūnų).
5. Įnagininkas (Kuo?): -u (draugu), -iu (broliu, kambariu, Vilniumi), -umi (sūnumi).
6. Vietininkas (Kur?): -e (drauge, Kaune), -yje (brolyje, kambaryje), -iuje (Vilniuje), -uje (sūnuje).
7. Šauksmininkas (Kreipinys): -e / -ai (drauge! Jonai!), -i (broli!), -y (kambary!), -au (sūnau! Vilniau!).`,
  },
  {
    id: 'case-table-feminine-singular',
    cefr: 'A1',
    moduleId: 'mod-03',
    category: 'case_table',
    title: 'Moteriškosios giminės daiktavardžių linksniavimas (Vienaskaita — 7 linksniai)',
    content: `Singular feminine noun declension across all 7 Lithuanian cases:
1. Vardininkas (Kas?): -a (kava, knyga), -ė (katė, stotelė, gerklė), -is (stotis, naktis).
2. Kilmininkas (Ko?): -os (kavos, knygos), -ės (katės, stotelės, gerklės), -ies (stoties, nakties).
3. Naudininkas (Kam?): -ai (kavai, knygai), -ei (katei, stotelei), -iai (stočiai, nakčiai).
4. Galininkas (Ką?): -ą (kavą, knygą), -ę (katę, stotelę, gerklę), -į (stotį, naktį).
5. Įnagininkas (Kuo?): -a (kava, knyga), -e (kate, stotele), -imi (stotimi, naktimi).
6. Vietininkas (Kur?): -oje (kavoje, knygoje), -ėje (katėje, stotelėje), -yje (stotyje, naktyje).
7. Šauksmininkas (Kreipinys): -a (mama! Aiste -> Aiste!), -e (kate! Aiste!), -ie (stotie! naktie!).`,
  },
  {
    id: 'case-table-plural-all-cases',
    cefr: 'A2',
    moduleId: 'mod-10',
    category: 'case_table',
    title: 'Daugiskaitos linksniavimas — Vyriškoji ir moteriškoji giminė (7 linksniai)',
    content: `Plural declension across all 7 Lithuanian cases:
Masculine (-as / -is / -ys / -us):
1. Vardininkas: -ai (draugai, dokumentai), -iai (broliai, kambariai), -ūs (sūnūs).
2. Kilmininkas: -ų (draugų, dokumentų), -ių (brolių, kambarių), -ų (sūnų). ALWAYS ends in nasal -ų / -ių!
3. Naudininkas: -ams (draugams), -iams (broliams), -ums (sūnums).
4. Galininkas: -us (draugus, dokumentus), -ius (brolius, kambarius), -us (sūnus).
5. Įnagininkas: -ais (draugais), -iais (broliais), -umis (sūnumis).
6. Vietininkas: -uose (drauguose, dokumentuose), -iuose (kambariuose), -uose (sūnuose).
7. Šauksmininkas: matches Plural Vardininkas (draugai! broliai!).

Feminine (-a / -ė / -is):
1. Vardininkas: -os (knygos), -ės (stotelės), -ys (stotys).
2. Kilmininkas: -ų (knygų), -ių (stotelių), -ių (stočių).
3. Naudininkas: -oms (knygoms), -ėms (stotelėms), -ims (stotims).
4. Galininkas: -as (knygas), -es (stoteles), -is (stotis).
5. Įnagininkas: -omis (knygomis), -ėmis (stotelėmis), -imis (stotimis).
6. Vietininkas: -ose (knygose), -ėse (stotelėse), -yse (stotyse).
7. Šauksmininkas: matches Plural Vardininkas (knygos! draugės!).`,
  },

  // =========================================================================
  // 2. VERB CONJUGATIONS & MOODS
  // =========================================================================
  {
    id: 'verb-buti-and-present',
    cefr: 'A1',
    moduleId: 'mod-01',
    category: 'verb_conjugation',
    title: 'Veiksmažodis „būti“ ir Esamasis laikas (3 asmenuotės)',
    content: `Verb "būti" (to be) in Present Tense: aš esu, tu esi, jis/ji yra, mes esame, jūs esate, jie/jos yra.
Negation of "būti": aš nesu, tu nesi, jis/ji nėra, mes nesame, jūs nesate. (Never write "ne esu" or "ne yra").
Three Lithuanian Present Tense conjugations:
- 1st conjugation (-a): dirbti -> dirbu, dirbi, dirba, dirbame, dirbate.
- 2nd conjugation (-i): mylėti -> myliu, myli, myli, mylime, mylite; turėti -> turiu, turi, turi.
- 3rd conjugation (-o): skaityti -> skaitau, skaitai, skaito, skaitome, skaitote; gyventi -> gyvenu, gyveni, gyvena.
Rule: Negation prefix "ne-" is ALWAYS attached directly to the verb (nedirbu, nemoku, neturiu).`,
  },
  {
    id: 'verb-past-simple',
    cefr: 'A2',
    moduleId: 'mod-07',
    category: 'verb_conjugation',
    title: 'Būtasis kartinis laikas (Past Simple)',
    content: `Būtasis kartinis laikas expresses completed past actions (markers: vakar, praeitą savaitę, pernai, anksčiau).
Two main stem types:
- -o stem (-au, -ai, -o, -ome, -ote): dirbti -> dirbau, dirbai, dirbo, dirbome, dirbote; būti -> buvau, buvai, buvo, buvome, buvote; eiti -> ėjau, ėjai, ėjo, ėjome, ėjote.
- -ė stem (-iau, -ei, -ė, -ėme, -ėte): žiūrėti -> žiūrėjau, žiūrėjai, žiūrėjo, žiūrėjome, žiūrėjote; valgyti -> valgiau, valgei, valgė, valgėme, valgėte; gerti -> gėriau, gėrei, gėrė.`,
  },
  {
    id: 'verb-future-tense',
    cefr: 'A2',
    moduleId: 'mod-08',
    category: 'verb_conjugation',
    title: 'Būsimasis laikas (Future Tense)',
    content: `Būsimasis laikas is formed from the infinitive stem (drop -ti) + -siu, -si, -s, -sime, -site:
- dirbti -> dirbsiu, dirbsi, dirbs, dirbsime, dirbsite.
- važiuoti -> važiuosiu, važiuosi, važiuos, važiuosime, važiuosite.
- būti -> būsiu, būsi, bus (short u in 3rd person!), būsime, būsite.
- lyti -> lis (3rd person short i).
- eiti -> eisiu, eisi, eis, eisime, eisite.
Time markers: rytoj, kitą savaitę, kitą vasarą, po valandos.`,
  },
  {
    id: 'verb-imperative-and-conditional',
    cefr: 'A2',
    moduleId: 'mod-09',
    category: 'verb_conjugation',
    title: 'Liepiamoji nuosaka (Imperative) ir Tariamoji nuosaka (Conditional)',
    content: `Liepiamoji nuosaka (Imperative) — infinitive stem + -k (tu), -kime (mes), -kite (jūs):
- eiti -> eik! eikime! eikite! (polite: Eikite tiesiai).
- gerti -> gerk! gerkite! (polite: Gerkite daug vandens).
- ilsėtis (reflexive) -> ilsėkis! ilsėkitės!
Tariamoji nuosaka (Conditional — polite requests and wishes) — infinitive stem + -čiau, -tum, -tų, -tume, -tumėte:
- norėti -> norėčiau (I would like), norėtum, norėtų.
- galėti -> galėčiau (Could I / I could), galėtum, galėtų (Ar galėčiau rezervuoti kambarį?).`,
  },
  {
    id: 'verb-reflexive-rules',
    cefr: 'A2',
    moduleId: 'mod-10',
    category: 'verb_conjugation',
    title: 'Sangrąžiniai veiksmažodžiai (-si / -is) ir priešdėlio taisyklė',
    content: `Reflexive verbs end in -tis in the infinitive (mokytis, keltis, registruotis, darytis).
1. Without prefix, reflexive marker stays at the end: aš mokausi, tu mokaisi, jis mokosi, mes mokomės, jūs mokotės.
2. CRITICAL RULE WITH PREFIXES (at-, už-, pa-, su-, ne-, etc.): the reflexive particle "-si-" ALWAYS moves between the prefix and the verb root:
   - už + si + registruoti -> užsiregistruoti (NEVER "užregistruotisi")
   - at + si + daryti -> atsidaryti (banko sąskaitą)
   - at + si + kelti -> atsikelsiu (future)
   - ne + si + mokyti -> nesimokau (negation pulls -si- inside!).`,
  },

  // =========================================================================
  // 3. COMMON BEGINNER ERROR TRAPS (HIGH-PRECISION GRAMMAR RULES)
  // =========================================================================
  {
    id: 'trap-partitive-genitive-coffee',
    cefr: 'A1',
    moduleId: 'mod-04',
    category: 'grammar',
    title: 'Klaidos spąstai: „Norėčiau kavos“ vs. „Norėčiau kavą“ (Dalinis Kilmininkas)',
    content: `Common beginner error: saying "Norėčiau kavą" (Accusative) instead of "Norėčiau kavos" (Genitive).
Rule: After "norėti / norėčiau" (to want / would like) and with uncountable food, drinks, or partial quantities, standard Lithuanian requires Kilmininkas (Genitive — ko?):
- Correct: Norėčiau kavos, arbatos, vandens, pieno, sriubos, cukraus.
- Incorrect: Norėčiau kavą / arbata / vandenį.
Compare with "perku" / "geriu" (specific whole item): Perku šviežią duoną (Galininkas), geriu juodą kavą (Galininkas).`,
  },
  {
    id: 'trap-negation-genitive',
    cefr: 'A1',
    moduleId: 'mod-03',
    category: 'grammar',
    title: 'Klaidos spąstai: Kilmininkas po neiginio („Neturiu brolio“, „Nėra pieno“)',
    content: `Common beginner error: using Accusative or Nominative after negated transitive verbs (e.g., "Neturiu brolį" or "Nebuvo pienas").
Rule: In standard Lithuanian, direct objects of negated verbs (neturiu, nemėgstu, nematau, neperku) AND subjects of negated existence (nėra, nebuvo, nebus) MUST take Kilmininkas (Genitive — ko?):
- Turiu brolį (Galininkas) -> Neturiu brolio (Kilmininkas).
- Turiu laiko / Neturiu laiko (Kilmininkas).
- Yra pienas -> Nėra pieno / Nebuvo šviežio pieno.`,
  },
  {
    id: 'trap-man-skauda-accusative',
    cefr: 'A2',
    moduleId: 'mod-09',
    category: 'grammar',
    title: 'Klaidos spąstai: „Man skauda galvą“ (Naudininkas + Galininkas)',
    content: `Common beginner error: saying "Aš skauda galva" or "Man skauda galva" (Nominative).
Rule: The construction for pain uses Naudininkas (Dative) for the person (man, tau, jam, jai) + "skauda" + Galininkas (Accusative — ką?) for the body part:
- Man skauda galvą (galva -> galvą).
- Man skauda gerklę (gerklė -> gerklę).
- Man skauda nugarą, skrandį, dantį, ausį.
Similarly, "patinka" uses Naudininkas for the person: Man patinka Vilnius / Man patinka sportuoti.`,
  },
  {
    id: 'trap-transport-instrumental-prepositions',
    cefr: 'A1',
    moduleId: 'mod-05',
    category: 'grammar',
    title: 'Transportas (Įnagininkas) ir prielinksniai į, iš, prie, ant',
    content: `1. Means of transport use bare Įnagininkas (Instrumental — kuo?) WITHOUT "su":
   - Correct: Važiuoju autobusu, traukiniu, automobiliu, dviračiu; skrendu lėktuvu.
   - Incorrect: Važiuoju su autobusu (calque from English/Russian).
2. Key prepositions and their mandatory cases:
   - į + Galininkas (motion into/to): į stotį, į Vilnių, į darbą.
   - iš + Kilmininkas (motion out of / origin): iš Lietuvos, iš stoties, iš darbo.
   - prie + Kilmininkas (next to / near): prie stotelės, prie parko.
   - ant + Kilmininkas (on top of): ant stalo.
   - su + Įnagininkas (together with): kava su pienu, su draugais.`,
  },
  {
    id: 'trap-connectors-and-comparatives',
    cefr: 'A2',
    moduleId: 'mod-11',
    category: 'grammar',
    title: 'Jungtukai (nes, todėl, bet, kad, kai) ir būdvardžių lyginimas',
    content: `Essential A2 sentence connectors (always preceded by a comma in standard Lithuanian):
- nes (because — introduces cause): Negaliu ateiti, nes dirbu.
- todėl (therefore / so — introduces result): Lijo, todėl likome namuose.
- bet (but — contrast): Šalta, bet gražu.
- kad (that — reported speech / opinion): Manau, kad ši knyga yra gera.
- kai (when — time clause): Kai turiu laiko, skaitau.
Comparative & Superlative adjectives:
- Comparative: -esnis (m.), -esnė (f.) + už + Galininkas (or nei + Vardininkas): Vilnius yra didesnis už Kauną; ši knyga yra geresnė.
- Superlative: -iausias (m.), -iausia (f.): didžiausias, geriausias.`,
  },

  // =========================================================================
  // 4. OFFICIAL NŠA A1 & A2 RUBRICS (READING, WRITING, LISTENING, SPEAKING)
  // =========================================================================
  {
    id: 'nsa-rubric-a1-overview',
    cefr: 'A1',
    moduleId: 'mod-06',
    category: 'nsa_rubric',
    title: 'NŠA A1 (Bazinė kategorija) egzamino vertinimo kriterijai',
    content: `Official NŠA A1 (Bazinė valstybinės kalbos mokėjimo kategorija) standards:
- Passing score: >= 60% overall across 4 skills (Reading, Listening, Writing, Speaking).
- Reading: Understand short public signs, schedules, opening hours, menus, simple emails, and ads.
- Listening: Each recording plays a MAXIMUM of 2 times. Candidates identify basic facts (time, price, place, simple plans).
- Writing (50–60 words): Fill out a personal form or write a short message/postcard answering 3 required bullet points. Assessed on task completion (40%), vocabulary & intelligibility (30%), and standard Lithuanian grammar/diacritics (30%).
- Speaking (10 min): 3 parts — Part 1 Self-introduction (Prisistatymas), Part 2 Daily life Q&A (Pokalbis apie kasdienybę), Part 3 Practical roleplay (Praktinė situacija: café, shop, directions).`,
  },
  {
    id: 'nsa-rubric-a2-overview',
    cefr: 'A2',
    moduleId: 'mod-12',
    category: 'nsa_rubric',
    title: 'NŠA A2 (I kategorija) egzamino vertinimo kriterijai',
    content: `Official NŠA A2 (Pirmoji valstybinės kalbos mokėjimo kategorija) standards:
- Passing score: >= 60% overall across 4 skills.
- Reading: Understand everyday notices, rental ads, medical/pharmacy instructions, municipal announcements, and personal emails.
- Listening: Audio plays a MAXIMUM of 2 times. Identify main ideas, past events, future plans, and practical instructions.
- Writing (60–80 words): Write an informal letter/email or short official request addressing 3–4 mandatory bullet points, using proper Lithuanian greeting and sign-off, connectors (nes, todėl, bet, kad), past/future tenses, and full diacritics (ą, č, ę, ė, į, š, ų, ū, ž).
- Speaking (12–14 min): 3 parts — Part 1 Self-introduction & background (2–3 min), Part 2 Everyday topics including past & future plans (4–5 min), Part 3 Practical Lithuanian service/health/travel roleplay (4–5 min).`,
  },
  {
    id: 'nsa-rubric-writing-grading',
    cefr: 'A2',
    moduleId: 'mod-11',
    category: 'nsa_rubric',
    title: 'NŠA Rašymo (Writing 50–80 žodžių) vertinimo rubrika',
    content: `NŠA Writing Evaluation Rubric (100 points total):
1. Task Completion & Bullet Points (30 pts): Addresses all 3–4 prompt bullet points clearly and meets the 50–80 word target range.
2. Structure & Cohesion (20 pts): Appropriate Lithuanian greeting (Labas, ... / Laba diena, ...), logical flow with connectors (nes, todėl, bet, o, taip pat), and sign-off (Iki, ... / Linkėjimai, ... / Pagarbiai, ...).
3. Grammar & Case Accuracy (30 pts): Correct noun cases (Kilmininkas after negation, Galininkas for direct objects, Vietininkas for places, Įnagininkas for transport), verb tense agreement (esamasis, būtasis kartinis, būsimasis), and reflexive prefix placement.
4. Orthography & Diacritics (20 pts): Accurate standard Lithuanian diacritics (ą, č, ę, ė, į, š, ų, ū, ž). Missing diacritics (e.g. "aciu", "kava" instead of "kavą", "saskaita" instead of "sąskaitą") reduce the orthography score.`,
  },
  {
    id: 'nsa-rubric-speaking-grading',
    cefr: 'A2',
    moduleId: 'mod-12',
    category: 'nsa_rubric',
    title: 'NŠA Kalbėjimo (Speaking) 4 kriterijų vertinimo rubrika',
    content: `NŠA Oral Exam Evaluation (4 pillars, 0–100 each, overall >= 60% to pass):
1. Pronunciation (Tarimas): Clear articulation of Lithuanian vowels, diphthongs (ie, uo), and consonants (č, š, ž), intelligible intonation.
2. Grammar & Cases (Gramatika ir linksniai): Accurate use of core cases (Vardininkas, Kilmininkas, Naudininkas, Galininkas, Įnagininkas, Vietininkas) and verb tenses calibrated to A1 (present, būti, modals) or A2 (past simple, future, conditional, reflexive).
3. Vocabulary (Žodynas): Sufficient everyday Lithuanian vocabulary for introductions, family, food, city, work, travel, health, and services without reverting to English.
4. Task Completion (Užduoties atlikimas): Completes all 3 interview stages (Prisistatymas, Pokalbis apie kasdienybę, Praktinė situacija), responds naturally to examiner follow-ups, and maintains polite tu/jūs register.`,
  },
];
