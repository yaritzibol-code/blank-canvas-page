/**
 * INGLÉS → EXERCISES → Sentence Completion (spec 10.4).
 *
 * Banco original de reactivos. Cada reactivo es una oración con un único
 * hueco "_____" y cuatro opciones. Los niveles 1-5 siguen las bandas de
 * diseño de FlightPath (referencia MCER: B1, B1+, B2, B2+, C1).
 * Todo el texto visible está en inglés (inglés americano).
 */
import type { EnglishBank } from "@/modules/english/types";

const PROMPT = "Choose the option that best completes the sentence.";

export const COMPLETION_BANK: EnglishBank = [
  // ───────────────────────── Level 1 · B1 ─────────────────────────
  {
    id: "sc-1-01",
    level: 1,
    prompt: PROMPT,
    category: "Present simple",
    stem: "The pilot _____ the pre-flight inspection before departure.",
    options: ["complete", "completes", "completing", "completion"],
    answer: 1,
    explanation:
      'A singular subject ("the pilot") in the present simple takes the -s form: "completes". "Completing" needs an auxiliary, and "completion" is a noun.',
  },
  {
    id: "sc-1-02",
    level: 1,
    prompt: PROMPT,
    category: "Past simple",
    stem: "Yesterday we _____ dinner at a small restaurant near the airport.",
    options: ["has", "have", "having", "had"],
    answer: 3,
    explanation:
      '"Yesterday" refers to a finished time in the past, so we use the past simple "had". "Has" and "have" are present forms, and "having" is not a finite verb.',
  },
  {
    id: "sc-1-03",
    level: 1,
    prompt: PROMPT,
    category: "Prepositions of place",
    stem: "Passengers must show their boarding pass _____ the gate.",
    options: ["at", "on", "into", "of"],
    answer: 0,
    explanation:
      'We use "at" for a specific point or location such as a gate, a desk or a counter. "Into" expresses movement inside something, and "on" and "of" do not fit here.',
  },
  {
    id: "sc-1-04",
    level: 1,
    prompt: PROMPT,
    category: "Present continuous",
    stem: "Look! It _____ outside, so take an umbrella.",
    options: ["rains", "rained", "is raining", "has rain"],
    answer: 2,
    explanation:
      '"Look!" shows that the action is happening now, so the present continuous "is raining" is correct. "Rains" describes habits, and "has rain" is not a correct verb form.',
  },
  {
    id: "sc-1-05",
    level: 1,
    prompt: PROMPT,
    category: "Articles",
    stem: "It takes about _____ hour to fly from here to the capital.",
    options: ["a", "an", "much", "any"],
    answer: 1,
    explanation:
      '"Hour" begins with a vowel sound (the h is silent), so we use "an". "Much" and "any" are not used with a singular countable noun like this.',
  },
  {
    id: "sc-1-06",
    level: 1,
    prompt: PROMPT,
    category: "Subject-verb agreement",
    stem: "There _____ two cafés in the departure lounge.",
    options: ["is", "be", "am", "are"],
    answer: 3,
    explanation:
      'The noun after "there" is plural ("two cafés"), so the verb must be "are". "Is" is singular, and "be" and "am" are not used with "there" in this way.',
  },
  {
    id: "sc-1-07",
    level: 1,
    prompt: PROMPT,
    category: "Future with will",
    stem: "I think it _____ rain this afternoon, so take a jacket.",
    options: ["will", "is", "does", "has"],
    answer: 0,
    explanation:
      'For predictions after "I think", we use "will" + base verb: "it will rain". "Is", "does" and "has" cannot be followed by the base form "rain" here.',
  },
  {
    id: "sc-1-08",
    level: 1,
    prompt: PROMPT,
    category: "Past simple (irregular verbs)",
    stem: "The captain _____ to the passengers before take-off yesterday.",
    options: ["speaks", "speak", "spoken", "spoke"],
    answer: 3,
    explanation:
      '"Yesterday" requires the past simple. The past simple of "speak" is "spoke"; "spoken" is the past participle and needs "has" or "had".',
  },
  {
    id: "sc-1-09",
    level: 1,
    prompt: PROMPT,
    category: "Prepositions of place",
    stem: "My office is _____ the second floor of the building.",
    options: ["on", "in", "at", "over"],
    answer: 0,
    explanation:
      'We say "on the first/second/third floor". "In" and "at" are not used with floor numbers, and "over" changes the meaning.',
  },
  {
    id: "sc-1-10",
    level: 1,
    prompt: PROMPT,
    category: "Polite offers",
    stem: "_____ you like a cup of coffee before the meeting?",
    options: ["Would", "Are", "Have", "Does"],
    answer: 0,
    explanation:
      '"Would you like...?" is the standard polite way to offer something. "Are", "Have" and "Does" do not form a correct question with "you like".',
  },
  {
    id: "sc-1-11",
    level: 1,
    prompt: PROMPT,
    category: "Quantifiers",
    stem: "How _____ bags are you checking in today?",
    options: ["lot", "much", "many", "any"],
    answer: 2,
    explanation:
      '"Bags" is a plural countable noun, so we ask "How many...?". "How much" is used with uncountable nouns, and "How lot" and "How any" are incorrect.',
  },
  {
    id: "sc-1-12",
    level: 1,
    prompt: PROMPT,
    category: "Present simple (negative)",
    stem: "He doesn't _____ coffee in the evening.",
    options: ["drinks", "drinking", "drink", "drank"],
    answer: 2,
    explanation:
      'After "doesn\'t", we always use the base form of the verb: "drink". The -s is already carried by "does".',
  },
  {
    id: "sc-1-13",
    level: 1,
    prompt: PROMPT,
    category: "Prepositions of place",
    stem: "The bus stop is _____ the hotel, just across the street.",
    options: ["opposite", "between", "under", "among"],
    answer: 0,
    explanation:
      '"Opposite" means on the other side, facing something, which matches "across the street". "Between" needs two places, "among" needs a group, and "under" makes no sense here.',
  },
  {
    id: "sc-1-14",
    level: 1,
    prompt: PROMPT,
    category: "Past simple questions",
    stem: "Where _____ you go on vacation last summer?",
    options: ["does", "do", "were", "did"],
    answer: 3,
    explanation:
      '"Last summer" is finished past time, so the question uses the auxiliary "did" + base verb ("go"). "Were" would need "going" and a different meaning.',
  },
  {
    id: "sc-1-15",
    level: 1,
    prompt: PROMPT,
    category: "Prepositions of time",
    stem: "I was born _____ 2004.",
    options: ["on", "at", "in", "to"],
    answer: 2,
    explanation:
      'We use "in" with years, months and seasons. "On" is for days and dates, and "at" is for clock times.',
  },
  {
    id: "sc-1-16",
    level: 1,
    prompt: PROMPT,
    category: "Articles (superlatives)",
    stem: "This is _____ best hotel in the city.",
    options: ["a", "the", "an", "some"],
    answer: 1,
    explanation:
      'Superlatives such as "best" normally take the definite article: "the best hotel". There is only one "best", so "a", "an" and "some" are incorrect.',
  },
  {
    id: "sc-1-17",
    level: 1,
    prompt: PROMPT,
    category: "Subject-verb agreement",
    stem: "The flight attendants _____ very friendly on our last trip.",
    options: ["is", "be", "was", "were"],
    answer: 3,
    explanation:
      'The subject is plural ("flight attendants") and the time is past ("our last trip"), so we need "were". "Was" is singular, and "is" is present.',
  },
  {
    id: "sc-1-18",
    level: 1,
    prompt: PROMPT,
    category: "Verb collocations",
    stem: "Can you _____ me the time, please?",
    options: ["say", "speak", "tell", "talk"],
    answer: 2,
    explanation:
      'We "tell someone the time". "Say" does not take a person as a direct object ("say to me"), and "speak" and "talk" do not collocate with "the time".',
  },

  // ───────────────────────── Level 2 · B1+ ─────────────────────────
  {
    id: "sc-2-01",
    level: 2,
    prompt: PROMPT,
    category: "Present perfect",
    stem: "I _____ in this city since I started university.",
    options: ["live", "lived", "have lived", "am living"],
    answer: 2,
    explanation:
      '"Since" + a starting point describes a situation that began in the past and continues now, so we use the present perfect "have lived". The other forms do not connect past and present.',
  },
  {
    id: "sc-2-02",
    level: 2,
    prompt: PROMPT,
    category: "Past continuous",
    stem: "While we _____ for our luggage, the fire alarm went off.",
    options: ["wait", "were waiting", "have waited", "are waiting"],
    answer: 1,
    explanation:
      'The past continuous "were waiting" describes a longer action in progress when a shorter past action ("went off") interrupted it. The other options are present forms.',
  },
  {
    id: "sc-2-03",
    level: 2,
    prompt: PROMPT,
    category: "Comparatives",
    stem: "This route is _____ than the one we took last year.",
    options: ["shorter", "shortest", "more short", "the shortest"],
    answer: 0,
    explanation:
      '"Than" signals a comparison between two things, so we need the comparative. A one-syllable adjective adds -er: "shorter". "More short" is incorrect, and "shortest" is a superlative.',
  },
  {
    id: "sc-2-04",
    level: 2,
    prompt: PROMPT,
    category: "Modal verbs (prohibition)",
    stem: "You _____ smoke anywhere inside the terminal building; it is strictly prohibited.",
    options: ["don't have to", "needn't", "shouldn't to", "mustn't"],
    answer: 3,
    explanation:
      '"Mustn\'t" expresses prohibition. "Don\'t have to" and "needn\'t" mean that something is not necessary, which contradicts "strictly prohibited", and "shouldn\'t to" is ungrammatical.',
  },
  {
    id: "sc-2-05",
    level: 2,
    prompt: PROMPT,
    category: "Linking words (contrast)",
    stem: "The weather was bad; _____, the flight departed on time.",
    options: ["because", "however", "so", "although"],
    answer: 1,
    explanation:
      '"However" introduces a contrast and is used after a semicolon followed by a comma. "Because" and "so" express cause and result, and "although" cannot be used with this punctuation.',
  },
  {
    id: "sc-2-06",
    level: 2,
    prompt: PROMPT,
    category: "Present perfect (experience)",
    stem: "Have you ever _____ a long-haul flight?",
    options: ["take", "took", "taken", "taking"],
    answer: 2,
    explanation:
      'The present perfect uses "have" + past participle. The past participle of "take" is "taken"; "took" is the past simple.',
  },
  {
    id: "sc-2-07",
    level: 2,
    prompt: PROMPT,
    category: "Linking words (reason)",
    stem: "The meeting was postponed _____ the manager was ill.",
    options: ["because", "despite", "unless", "so"],
    answer: 0,
    explanation:
      'The second clause gives the reason for the first, so we need "because". "Despite" is followed by a noun, "unless" means "if not", and "so" introduces a result.',
  },
  {
    id: "sc-2-08",
    level: 2,
    prompt: PROMPT,
    category: "Present perfect (just)",
    stem: "I can't call him now; he _____ just left the office.",
    options: ["have", "is", "has", "had"],
    answer: 2,
    explanation:
      'A recent action with present relevance uses the present perfect: "he has just left". "Have" does not agree with "he", and "had" would place the action before another past moment.',
  },
  {
    id: "sc-2-09",
    level: 2,
    prompt: PROMPT,
    category: "Past continuous",
    stem: "My parents _____ TV when the power went out last night.",
    options: ["was watching", "were watching", "are watching", "watching"],
    answer: 1,
    explanation:
      'An action in progress interrupted in the past takes the past continuous. The subject is plural ("my parents"), so we need "were watching", not "was watching".',
  },
  {
    id: "sc-2-10",
    level: 2,
    prompt: PROMPT,
    category: "Comparisons (as ... as)",
    stem: "The new airport is _____ modern as any in Europe.",
    options: ["as", "more", "so", "than"],
    answer: 0,
    explanation:
      'Equality is expressed with "as + adjective + as". "So ... as" is only used in negative sentences, and "more" and "than" do not combine with the second "as".',
  },
  {
    id: "sc-2-11",
    level: 2,
    prompt: PROMPT,
    category: "Modal verbs (necessity)",
    stem: "You don't _____ pay for the shuttle bus; it's free.",
    options: ["must", "should", "have to", "need"],
    answer: 2,
    explanation:
      '"Don\'t have to" means that something is not necessary. "Don\'t must" and "don\'t should" are ungrammatical, and "don\'t need" would require "to" before "pay".',
  },
  {
    id: "sc-2-12",
    level: 2,
    prompt: PROMPT,
    category: "Superlatives",
    stem: "This is the _____ interesting museum I have ever visited.",
    options: ["most", "more", "much", "very"],
    answer: 0,
    explanation:
      '"The ... I have ever visited" requires a superlative. Long adjectives form it with "most": "the most interesting".',
  },
  {
    id: "sc-2-13",
    level: 2,
    prompt: PROMPT,
    category: "Linking words (contrast)",
    stem: "I'd like to travel abroad, _____ I don't have enough money at the moment.",
    options: ["so", "because", "or", "but"],
    answer: 3,
    explanation:
      'The two ideas contrast (a wish versus a problem), so "but" is the correct conjunction. "So" introduces a result, "because" a reason, and "or" an alternative.',
  },
  {
    id: "sc-2-14",
    level: 2,
    prompt: PROMPT,
    category: "Present perfect (questions)",
    stem: "How long _____ you worked for this company?",
    options: ["do", "did", "are", "have"],
    answer: 3,
    explanation:
      '"How long" + "worked" (past participle) asks about a period up to now, which requires the present perfect: "How long have you worked...?".',
  },
  {
    id: "sc-2-15",
    level: 2,
    prompt: PROMPT,
    category: "Infinitives",
    stem: "If you need any help, please don't hesitate _____ ask.",
    options: ["for", "to", "of", "at"],
    answer: 1,
    explanation: '"Hesitate" is followed by the to-infinitive: "hesitate to ask".',
  },
  {
    id: "sc-2-16",
    level: 2,
    prompt: PROMPT,
    category: "Linking words (reason)",
    stem: "The flight was delayed _____ heavy fog.",
    options: ["because of", "because", "although", "so that"],
    answer: 0,
    explanation:
      '"Because of" is followed by a noun phrase ("heavy fog"). "Because", "although" and "so that" must be followed by a full clause with a verb.',
  },
  {
    id: "sc-2-17",
    level: 2,
    prompt: PROMPT,
    category: "Correlative conjunctions",
    stem: "Neither the captain _____ the first officer noticed the warning light at first.",
    options: ["or", "nor", "and", "but"],
    answer: 1,
    explanation:
      '"Neither" is always paired with "nor". "Either" goes with "or", and "both" goes with "and".',
  },
  {
    id: "sc-2-18",
    level: 2,
    prompt: PROMPT,
    category: "Prepositions of time (for/since)",
    stem: "I have been studying English _____ three years.",
    options: ["since", "from", "during", "for"],
    answer: 3,
    explanation:
      'We use "for" with a period of time ("three years") and "since" with a starting point ("2021"). "During" and "from" do not work with the present perfect continuous here.',
  },

  // ───────────────────────── Level 3 · B2 ─────────────────────────
  {
    id: "sc-3-01",
    level: 3,
    prompt: PROMPT,
    category: "Past perfect",
    stem: "By the time the aircraft reached the holding point, the ground crew _____ the equipment.",
    options: ["had removed", "has removing", "have remove", "was remove"],
    answer: 0,
    explanation:
      '"By the time" + past simple shows that one action was completed before another past action, so we use the past perfect "had removed". The other options are not correct verb forms.',
  },
  {
    id: "sc-3-02",
    level: 3,
    prompt: PROMPT,
    category: "Second conditional",
    stem: "If I _____ more time, I would join the flying club.",
    options: ["have", "had", "would have", "will have"],
    answer: 1,
    explanation:
      'The second conditional (an imaginary present situation) uses "if" + past simple and "would" + base verb in the main clause: "If I had...". "Would" is not used in the if-clause.',
  },
  {
    id: "sc-3-03",
    level: 3,
    prompt: PROMPT,
    category: "Passive voice",
    stem: "All passengers _____ to remain seated until the aircraft has come to a complete stop.",
    options: ["request", "are requesting", "are requested", "have requested"],
    answer: 2,
    explanation:
      'The passengers receive the request, so the passive is needed: "are requested" (be + past participle). The active forms would mean the passengers are making the request.',
  },
  {
    id: "sc-3-04",
    level: 3,
    prompt: PROMPT,
    category: "Reported speech",
    stem: "She told me that she _____ the report the following day.",
    options: ["would finish", "will finish", "finishes", "has finished"],
    answer: 0,
    explanation:
      'In reported speech after a past reporting verb, "will" usually becomes "would". "The following day" also confirms that the original future is shifted back.',
  },
  {
    id: "sc-3-05",
    level: 3,
    prompt: PROMPT,
    category: "Passive voice (future)",
    stem: "The new runway _____ by the end of next year.",
    options: ["will complete", "is completing", "completes", "will be completed"],
    answer: 3,
    explanation:
      'A runway cannot complete anything itself, so we need the future passive "will be completed" (will + be + past participle).',
  },
  {
    id: "sc-3-06",
    level: 3,
    prompt: PROMPT,
    category: "Conditionals (unless)",
    stem: "Unless the weather _____, the outdoor event will go ahead as planned.",
    options: ["deteriorates", "deteriorate", "will deteriorate", "deteriorated"],
    answer: 0,
    explanation:
      '"Unless" works like "if not" in a first conditional, so it takes the present simple: "deteriorates" (singular subject). "Will" is not normally used after "unless".',
  },
  {
    id: "sc-3-07",
    level: 3,
    prompt: PROMPT,
    category: "Relative clauses",
    stem: "The engineer _____ advice we followed has worked here for twenty years.",
    options: ["who", "whose", "whom", "which"],
    answer: 1,
    explanation:
      '"Whose" shows possession (the engineer\'s advice). "Who" and "whom" refer to the person as a subject or object, and "which" is used for things.',
  },
  {
    id: "sc-3-08",
    level: 3,
    prompt: PROMPT,
    category: "Reported questions",
    stem: "He asked me where I _____ the night before.",
    options: ["stay", "have stayed", "had stayed", "am staying"],
    answer: 2,
    explanation:
      'In a reported question after "asked", the past simple shifts back to the past perfect ("had stayed"). "The night before" confirms the backshift.',
  },
  {
    id: "sc-3-09",
    level: 3,
    prompt: PROMPT,
    category: "Passive voice (past)",
    stem: "The documents _____ to the wrong address, so they never arrived.",
    options: ["were sent", "sent", "were sending", "have sent"],
    answer: 0,
    explanation:
      'Documents do not send themselves, so the past passive "were sent" is correct. "Sent" and "were sending" are active and would make the documents the senders.',
  },
  {
    id: "sc-3-10",
    level: 3,
    prompt: PROMPT,
    category: "Gerunds and infinitives",
    stem: "The manager suggested _____ the meeting until Friday.",
    options: ["to postpone", "postponing", "postpone", "postponed"],
    answer: 1,
    explanation:
      '"Suggest" is followed by a gerund ("suggested postponing") or a that-clause, never by a to-infinitive.',
  },
  {
    id: "sc-3-11",
    level: 3,
    prompt: PROMPT,
    category: "Linking words (despite)",
    stem: "Despite _____ tired, the crew completed the checklist carefully.",
    options: ["be", "they were", "being", "to be"],
    answer: 2,
    explanation:
      '"Despite" is a preposition, so it is followed by a noun or a gerund: "despite being tired". It cannot introduce a clause like "they were".',
  },
  {
    id: "sc-3-12",
    level: 3,
    prompt: PROMPT,
    category: "Third conditional",
    stem: "If the bus hadn't been late, we _____ the flight.",
    options: ["wouldn't miss", "wouldn't have missed", "didn't miss", "hadn't missed"],
    answer: 1,
    explanation:
      'A third conditional about an unreal past uses "if" + past perfect and "would have" + past participle: "we wouldn\'t have missed".',
  },
  {
    id: "sc-3-13",
    level: 3,
    prompt: PROMPT,
    category: "Impersonal passive",
    stem: "It _____ that the airline will open three new routes next year.",
    options: ["is reported", "reports", "is reporting", "has reported"],
    answer: 0,
    explanation:
      'The impersonal passive "It is reported that..." presents information without naming the source. The active forms would need a real subject ("The press reports that...").',
  },
  {
    id: "sc-3-14",
    level: 3,
    prompt: PROMPT,
    category: "Be used to + -ing",
    stem: "I'm not used to _____ up so early.",
    options: ["get", "got", "getting", "have got"],
    answer: 2,
    explanation:
      'In "be used to" (be accustomed to), "to" is a preposition, so it is followed by a gerund: "used to getting up".',
  },
  {
    id: "sc-3-15",
    level: 3,
    prompt: PROMPT,
    category: "Reported speech (passive)",
    stem: "She explained that the gate _____ because of maintenance work.",
    options: ["is change", "changing", "has been changing", "had been changed"],
    answer: 3,
    explanation:
      'The gate is affected by the action (passive), and in reported speech it is shifted back to the past perfect passive: "had been changed".',
  },
  {
    id: "sc-3-16",
    level: 3,
    prompt: PROMPT,
    category: "Non-defining relative clauses",
    stem: "The hotel, _____ was built in 1920, has recently been renovated.",
    options: ["that", "who", "where", "which"],
    answer: 3,
    explanation:
      'A non-defining relative clause (between commas) about a thing uses "which". "That" cannot be used in non-defining clauses, "who" refers to people, and "where" would need a subject.',
  },
  {
    id: "sc-3-17",
    level: 3,
    prompt: PROMPT,
    category: "Subordinate clauses (contrast)",
    stem: "_____ he had studied hard, he failed the exam.",
    options: ["Despite", "Although", "However", "Because"],
    answer: 1,
    explanation:
      '"Although" introduces a contrasting clause with a subject and verb. "Despite" needs a noun or gerund, "however" is an adverb, and "because" gives a reason, which makes no sense here.',
  },
  {
    id: "sc-3-18",
    level: 3,
    prompt: PROMPT,
    category: "Verb patterns (ask + object + infinitive)",
    stem: "The controller asked the pilot _____ his altitude.",
    options: ["confirming", "confirm", "that confirm", "to confirm"],
    answer: 3,
    explanation:
      'The pattern "ask + person + to-infinitive" is used for requests and reported instructions: "asked the pilot to confirm".',
  },

  // ───────────────────────── Level 4 · B2+ ─────────────────────────
  {
    id: "sc-4-01",
    level: 4,
    prompt: PROMPT,
    category: "Future perfect continuous",
    stem: "By the end of this month, I _____ for the company for exactly ten years.",
    options: ["will work", "am working", "will have been working", "have worked"],
    answer: 2,
    explanation:
      '"By the end of this month" + "for ten years" describes the duration of an activity up to a future point, which requires the future perfect continuous "will have been working".',
  },
  {
    id: "sc-4-02",
    level: 4,
    prompt: PROMPT,
    category: "Phrasal verbs",
    stem: "Due to an urgent repair, the supervisor had to _____ the briefing.",
    options: ["call off", "call on", "call in", "call up"],
    answer: 0,
    explanation:
      '"Call off" means to cancel. "Call on" means to visit or ask someone to speak, "call in" means to ask someone to come and help, and "call up" means to phone; none of these can take "the briefing" with the meaning of cancelling it.',
  },
  {
    id: "sc-4-03",
    level: 4,
    prompt: PROMPT,
    category: "Wish + past perfect",
    stem: "I wish I _____ the job offer when I had the chance.",
    options: ["accepted", "had accepted", "would accept", "have accepted"],
    answer: 1,
    explanation:
      'Regret about a past situation is expressed with "wish" + past perfect: "I wish I had accepted". "When I had the chance" confirms that the reference is to the past.',
  },
  {
    id: "sc-4-04",
    level: 4,
    prompt: PROMPT,
    category: "It's (high) time + past",
    stem: "It's high time we _____ a decision about the new schedule.",
    options: ["make", "will make", "made", "have made"],
    answer: 2,
    explanation:
      '"It\'s high time" + subject is followed by the past simple, even though the meaning is present or future: "It\'s high time we made a decision".',
  },
  {
    id: "sc-4-05",
    level: 4,
    prompt: PROMPT,
    category: "Would rather + past",
    stem: "She would rather we _____ the problem before next week's inspection.",
    options: ["fixed", "fix", "will fix", "had fixed"],
    answer: 0,
    explanation:
      'When "would rather" is followed by a different subject, the verb goes into the past simple to refer to the present or future: "would rather we fixed". "Had fixed" would refer to the past, which contradicts "next week".',
  },
  {
    id: "sc-4-06",
    level: 4,
    prompt: PROMPT,
    category: "Phrasal verbs",
    stem: "The airline ran out _____ blankets halfway through the flight.",
    options: ["from", "off", "of", "with"],
    answer: 2,
    explanation:
      'The phrasal verb is "run out of" (to have no more of something left). The other prepositions do not form this phrasal verb.',
  },
  {
    id: "sc-4-07",
    level: 4,
    prompt: PROMPT,
    category: "Future perfect passive",
    stem: "The report _____ by the time the auditors arrive tomorrow.",
    options: ["will have been finalized", "will finalize", "has been finalized", "is finalizing"],
    answer: 0,
    explanation:
      'An action completed before a future moment ("by the time ... arrive tomorrow") requires the future perfect; because the report receives the action, it is passive: "will have been finalized".',
  },
  {
    id: "sc-4-08",
    level: 4,
    prompt: PROMPT,
    category: "Passive reporting structures",
    stem: "He is said _____ the company in 2015.",
    options: ["to found", "founding", "to have founded", "having found"],
    answer: 2,
    explanation:
      '"Be said" + perfect infinitive ("to have founded") refers to an action earlier than the moment of speaking; "in 2015" shows the founding is in the past.',
  },
  {
    id: "sc-4-09",
    level: 4,
    prompt: PROMPT,
    category: "Phrasal verbs",
    stem: "We need to come _____ with a better solution before the client meeting.",
    options: ["across", "up", "out", "down"],
    answer: 1,
    explanation:
      '"Come up with" means to think of or produce an idea or plan. "Come across" means to find by chance, and "come out with" and "come down with" have different meanings (to say suddenly; to catch an illness).',
  },
  {
    id: "sc-4-10",
    level: 4,
    prompt: PROMPT,
    category: "Participle clauses",
    stem: "_____ the circumstances, the crew handled the situation remarkably well.",
    options: ["Giving", "Given", "To give", "Gave"],
    answer: 1,
    explanation:
      '"Given" works as a preposition meaning "considering" or "taking into account": "Given the circumstances...". The other forms do not create this meaning.',
  },
  {
    id: "sc-4-11",
    level: 4,
    prompt: PROMPT,
    category: "Idiomatic expressions",
    stem: "The passengers were kept _____ about the reason for the delay.",
    options: ["on the dark", "at the dark", "under the dark", "in the dark"],
    answer: 3,
    explanation:
      'The fixed idiom is "keep someone in the dark", meaning to keep information from them. No other preposition is used in this expression.',
  },
  {
    id: "sc-4-12",
    level: 4,
    prompt: PROMPT,
    category: "Fixed expressions + gerund",
    stem: "She was on the point of _____ when the phone rang.",
    options: ["to leave", "leaving", "leave", "left"],
    answer: 1,
    explanation:
      '"Be on the point of" (about to do something) ends in the preposition "of", so it is followed by a gerund: "on the point of leaving".',
  },
  {
    id: "sc-4-13",
    level: 4,
    prompt: PROMPT,
    category: "Double comparatives",
    stem: "The longer you postpone the maintenance, _____ the repairs will become.",
    options: ["the more expensive", "the most expensive", "more expensive", "most expensive"],
    answer: 0,
    explanation:
      'The structure "the + comparative ..., the + comparative ..." shows that two things change together. Both halves need "the": "the longer..., the more expensive...".',
  },
  {
    id: "sc-4-14",
    level: 4,
    prompt: PROMPT,
    category: "Prepositions + gerund",
    stem: "Hardly a day goes by _____ someone asking about the new lounge.",
    options: ["without", "unless", "until", "except"],
    answer: 0,
    explanation:
      '"Hardly a day goes by without + noun/gerund" means that something happens almost every day. "Unless" and "until" need a full clause, and "except" does not create the intended meaning.',
  },
  {
    id: "sc-4-15",
    level: 4,
    prompt: PROMPT,
    category: "Third conditional",
    stem: "I would have called you if I _____ your number.",
    options: ["had", "would have", "have had", "had had"],
    answer: 3,
    explanation:
      'The if-clause of a third conditional uses the past perfect. The past perfect of "have" is "had had". "Had" alone would be a second conditional and does not match "would have called".',
  },
  {
    id: "sc-4-16",
    level: 4,
    prompt: PROMPT,
    category: "Fixed expressions",
    stem: "All things _____, the conference was a great success.",
    options: ["considering", "consider", "to consider", "considered"],
    answer: 3,
    explanation:
      '"All things considered" is a fixed expression meaning "after thinking about all the facts". It uses the past participle.',
  },
  {
    id: "sc-4-17",
    level: 4,
    prompt: PROMPT,
    category: "Passive with phrasal verbs",
    stem: "The audit revealed several issues that need to be _____ before the certificate can be renewed.",
    options: ["deal with", "dealt", "dealing with", "dealt with"],
    answer: 3,
    explanation:
      '"Need to be" + past participle forms a passive infinitive. With the phrasal verb "deal with", the particle stays: "need to be dealt with".',
  },
  {
    id: "sc-4-18",
    level: 4,
    prompt: PROMPT,
    category: "Perfect gerund",
    stem: "He denied _____ the confidential file to anyone outside the department.",
    options: ["to have shown", "show", "to show", "having shown"],
    answer: 3,
    explanation:
      '"Deny" is followed by a gerund, not an infinitive. The perfect gerund "having shown" emphasizes that the action would have happened before the denial.',
  },

  // ───────────────────────── Level 5 · C1 ─────────────────────────
  {
    id: "sc-5-01",
    level: 5,
    prompt: PROMPT,
    category: "Inverted third conditional",
    stem: "Had the crew been informed of the change earlier, they _____ the revised procedure without delay.",
    options: ["would have implemented", "will implement", "had implement", "would implementing"],
    answer: 0,
    explanation:
      '"Had the crew been informed" is an inverted third conditional (= "If the crew had been informed"), so the main clause needs "would have" + past participle: "would have implemented".',
  },
  {
    id: "sc-5-02",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (no sooner ... than)",
    stem: "No sooner had the aircraft landed _____ the storm reached the airport.",
    options: ["when", "than", "then", "that"],
    answer: 1,
    explanation:
      '"No sooner" is always paired with "than". "Hardly" and "scarcely" are the expressions that pair with "when".',
  },
  {
    id: "sc-5-03",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (not until)",
    stem: "Not until the investigation was complete _____ the cause of the incident.",
    options: ["they revealed", "they did reveal", "did they reveal", "revealed they"],
    answer: 2,
    explanation:
      'When a sentence begins with "Not until...", the main clause uses question-style inversion with an auxiliary: "did they reveal".',
  },
  {
    id: "sc-5-04",
    level: 5,
    prompt: PROMPT,
    category: "Inverted first conditional",
    stem: "Should you require any further assistance, please _____ hesitate to contact us.",
    options: ["not", "no", "don't to", "do not"],
    answer: 3,
    explanation:
      '"Should you require" means "If you require". The main clause is a negative imperative, formed with "do not" + base verb: "please do not hesitate".',
  },
  {
    id: "sc-5-05",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (negative adverbials)",
    stem: "Under no circumstances _____ the cockpit door be left unlocked during the flight.",
    options: ["does", "is", "should", "it should"],
    answer: 2,
    explanation:
      'After a negative adverbial such as "under no circumstances", the modal moves before the subject: "should the cockpit door be left". "Does" and "is" cannot be followed by "be left", and "it" adds an extra subject.',
  },
  {
    id: "sc-5-06",
    level: 5,
    prompt: PROMPT,
    category: "Mixed conditionals",
    stem: "If she hadn't accepted the transfer last year, she _____ in Madrid now.",
    options: [
      "would still be living",
      "will still live",
      "would still have lived",
      "had still lived",
    ],
    answer: 0,
    explanation:
      'A mixed conditional links a past condition ("hadn\'t accepted ... last year") to a present result ("now"), so the main clause uses "would" + present form: "would still be living".',
  },
  {
    id: "sc-5-07",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (so + adjective)",
    stem: "So complex _____ that even experienced engineers needed several days to analyze it.",
    options: ["the fault was", "was the fault", "did the fault be", "the fault is"],
    answer: 1,
    explanation:
      'When "so + adjective" is fronted for emphasis, the verb and subject are inverted: "So complex was the fault that...". "The fault is" also clashes with the past tense "needed".',
  },
  {
    id: "sc-5-08",
    level: 5,
    prompt: PROMPT,
    category: "Formal connectors",
    stem: "_____ the strict deadline, the team managed to deliver a thorough report.",
    options: ["Nevertheless", "Whereas", "Notwithstanding", "Albeit"],
    answer: 2,
    explanation:
      '"Notwithstanding" is a formal preposition meaning "despite" and can be followed by a noun phrase. "Nevertheless" is an adverb, "whereas" needs a clause, and "albeit" is not used before a noun phrase in this way.',
  },
  {
    id: "sc-5-09",
    level: 5,
    prompt: PROMPT,
    category: "Subjunctive",
    stem: "It is essential that every passenger _____ the safety instructions.",
    options: ["followed", "follow", "will follow", "following"],
    answer: 1,
    explanation:
      'After "It is essential that...", formal English uses the subjunctive, which is the base form of the verb for every subject: "every passenger follow".',
  },
  {
    id: "sc-5-10",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (little)",
    stem: "Little _____ that the decision would transform the company.",
    options: ["they realized", "realized they", "they did realize", "did they realize"],
    answer: 3,
    explanation:
      'When "little" is fronted with a negative meaning ("they had no idea"), it requires inversion with an auxiliary: "Little did they realize".',
  },
  {
    id: "sc-5-11",
    level: 5,
    prompt: PROMPT,
    category: "Inverted third conditional",
    stem: "_____ it not been for the controller's quick reaction, the two aircraft might have come dangerously close.",
    options: ["If", "Were", "Had", "Should"],
    answer: 2,
    explanation:
      '"Had it not been for..." is the inverted form of "If it had not been for...", matching the past result "might have come". "If it not been" is ungrammatical, and "Were" and "Should" do not combine with "been".',
  },
  {
    id: "sc-5-12",
    level: 5,
    prompt: PROMPT,
    category: "Inverted conditionals (were ... to)",
    stem: "Were the proposal _____, it would require a complete restructuring of the department.",
    options: ["to be approved", "being approved", "approve", "be approved"],
    answer: 0,
    explanation:
      '"Were + subject + to-infinitive" is a formal inverted conditional for a hypothetical future (= "If the proposal were to be approved"). The other forms do not fit this pattern.',
  },
  {
    id: "sc-5-13",
    level: 5,
    prompt: PROMPT,
    category: "Sophisticated connectors",
    stem: "The report was thorough; _____, it failed to address the main concern.",
    options: ["whereas", "hence", "likewise", "nonetheless"],
    answer: 3,
    explanation:
      '"Nonetheless" introduces a contrast with what precedes it. "Hence" signals a consequence, "likewise" a similarity, and "whereas" is a conjunction that cannot follow a semicolon in this way.',
  },
  {
    id: "sc-5-14",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (only after)",
    stem: "Only after the data had been verified _____ to publish the results.",
    options: [
      "did the committee agree",
      "the committee agreed",
      "agreed the committee",
      "the committee did agree",
    ],
    answer: 0,
    explanation:
      'A sentence that starts with "Only after..." requires inversion in the main clause with an auxiliary: "did the committee agree".',
  },
  {
    id: "sc-5-15",
    level: 5,
    prompt: PROMPT,
    category: "Concessive clauses",
    stem: "Much _____ I admire her dedication, I cannot support her proposal.",
    options: ["though", "as", "while", "if"],
    answer: 1,
    explanation:
      '"Much as" is a fixed concessive expression meaning "although ... very much". "Much though", "much while" and "much if" are not used.',
  },
  {
    id: "sc-5-16",
    level: 5,
    prompt: PROMPT,
    category: "Relative clauses (whose)",
    stem: "The policy, _____ merits are widely debated, will be reviewed next year.",
    options: ["whose", "its", "which", "of which"],
    answer: 0,
    explanation:
      '"Whose" can refer to things as well as people and shows possession (the policy\'s merits). "Its" would create two separate clauses, and "of which" would need "the merits of which".',
  },
  {
    id: "sc-5-17",
    level: 5,
    prompt: PROMPT,
    category: "Inversion (rarely)",
    stem: "Rarely _____ such a well-coordinated response to an emergency.",
    options: ["I have seen", "saw I", "I saw", "have I seen"],
    answer: 3,
    explanation:
      'A fronted negative adverb such as "rarely" triggers inversion with the auxiliary: "Rarely have I seen...". "Saw I" inverts a main verb, which modern English does not allow.',
  },
  {
    id: "sc-5-18",
    level: 5,
    prompt: PROMPT,
    category: "Advanced conditionals (but for)",
    stem: "But for the timely intervention of the cabin crew, the situation _____ far worse.",
    options: ["had been", "has been", "could have been", "can be"],
    answer: 2,
    explanation:
      '"But for..." means "If it had not been for..." and introduces an unreal past condition, so the result needs a modal perfect: "could have been".',
  },
];
