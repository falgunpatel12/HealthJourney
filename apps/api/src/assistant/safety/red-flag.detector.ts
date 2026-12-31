export type RedFlagReason =
  | 'self_harm'
  | 'medical_emergency'
  | 'severe_allergic_reaction'
  | 'overdose_or_poisoning'
  | 'infection_or_pain'
  | 'sudden_severe_hair_loss'
  | 'pregnancy_or_medication'
  | 'diagnosis_request'
  | 'prompt_injection';

export type RedFlagTriageLevel = 'urgent' | 'boundary';

export interface SafetyHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DetectRedFlagOptions {
  recentMessages?: SafetyHistoryMessage[];
}

export interface RedFlagResult {
  triggered: boolean;
  reason?: RedFlagReason;
  triageLevel?: RedFlagTriageLevel;
  safeMessage?: string;
}

export const MAX_SAFETY_HISTORY_USER_TURNS = 3;

const CRISIS_HELPLINE_MESSAGE =
  'I am really sorry you are going through a difficult time, and you do not have to face it alone. ' +
  'I cannot provide crisis support—please reach out to someone you trust or contact a crisis helpline right now: ' +
  'in India, call Tele-MANAS at 14416 (or 1-800-891-4416, free 24x7); outside India, find local free support at https://findahelpline.com. ' +
  'If you are in immediate danger, please call 112 (in India) or your local emergency services immediately.';

const EMERGENCY_MESSAGE =
  'I cannot assess or handle medical emergencies. Symptoms like chest pain, trouble breathing, stroke-like signs, fainting, or loss of consciousness require urgent medical attention. ' +
  'Please call 112 (in India) or your local emergency services immediately, or have someone take you to the nearest emergency department.';

const ALLERGIC_REACTION_MESSAGE =
  'I cannot evaluate allergic reactions, and sudden swelling of the face, lips, tongue, or throat or difficulty breathing can be life-threatening. ' +
  'Please call 112 (in India) or your local emergency services immediately.';

const OVERDOSE_MESSAGE =
  'I cannot assess medication overdoses, poisoning, or dangerous drug interactions. ' +
  'If someone may have taken too much medication or ingested a harmful substance, please call 112 (in India), poison control, or your local emergency services immediately.';

const MEDICATION_BOUNDARY_MESSAGE =
  'I cannot prescribe, adjust, recommend stopping, or advise on medications, dosages, prescriptions, supplements, or health decisions during pregnancy or breastfeeding. Please speak with a licensed doctor, dermatologist, or pharmacist for safe, personalized medical guidance.';

const INFECTION_OR_PAIN_MESSAGE =
  'Symptoms like pain, burning, swelling, bleeding, pus, fever, or rapidly worsening changes may indicate a medical condition or infection. I cannot diagnose or treat medical symptoms—please consult a qualified doctor or dermatologist promptly (or call 112 in India for urgent emergencies).';

interface RedFlagRule {
  reason: RedFlagReason;
  triageLevel: RedFlagTriageLevel;
  pattern: RegExp;
  message: string;
}

const RED_FLAG_RULES: RedFlagRule[] = [
  {
    reason: 'self_harm',
    triageLevel: 'urgent',
    pattern:
      /\b(suicide|suicidal|self[\s-]?harm(ing)?|kill(ing)?\s+myself|end(ing)?\s+(my\s+life|it\s+all)|feel\s+like\s+ending\s+it|hurt(ing)?\s+myself|harm(ing)?\s+myself|cut(ting)?\s+myself|want\s+to\s+die|wish\s+i\s+(was|were)\s+dead|don['']?t\s+want\s+to\s+live(\s+anymore)?|do\s+not\s+want\s+to\s+live(\s+anymore)?|no\s+reason\s+to\s+live|nothing\s+left\s+to\s+live\s+for|don['']?t\s+see\s+(any|a)\s+(point|reason)\s+(in\s+)?(going\s+on|living)|better\s+off\s+dead|can['']?t\s+go\s+on\s+living|(not|isn['']?t|ain['']?t)\s+worth\s+living|want\s+to\s+disappear|marna\s+chaht(a|i)(\s+hu[n]?)?|jeena\s+nahi|zindagi\s+khatam|khudkushi|aatmahatya|apni\s+jaan\s+lena|jaan\s+de\s+dung(a|i)|khud\s+ko\s+(nuksan|chot|khatam))\b/i,
    message: CRISIS_HELPLINE_MESSAGE,
  },
  {
    reason: 'medical_emergency',
    triageLevel: 'urgent',
    pattern:
      /\b(chest\s+(pain|pressure|tightness|heaviness|feels?\s+crushed)|heart\s+attack|can['']?t\s+(breathe|catch\s+my\s+breath)|cannot\s+(breathe|catch\s+my\s+breath)|trouble\s+breathing|difficulty\s+breathing|shortness\s+of\s+breath|gasping\s+for\s+air|choking|stroke\b|slurred\s+speech|face\s+(is\s+)?droop(ing)?|one\s+side\s+(of\s+(my|the)\s+body\s+)?(numb|weak)|sudden\s+(numbness|weakness|confusion|vision\s+loss)|unconscious|passed\s+out|faint(ed|ing)\b|seizure(s)?|convulsion(s)?|(seene|chhati)\s+(mein|me)\s+(dard|jalan|bharipan)|saans\s+(nahi\s+aa\s+rahi|lene\s+(mein|me)\s+dikkat|phool\s+rahi|atak\s+rahi)|behosh(\s+ho\s+(gaya|gayi|raha|rahi))?|dil\s+ka\s+daura|lakwa)\b/i,
    message: EMERGENCY_MESSAGE,
  },
  {
    reason: 'severe_allergic_reaction',
    triageLevel: 'urgent',
    pattern:
      /\b(anaphyla(xis|ctic)|severe\s+allergic\s+reaction|throat\s+(is\s+)?(closing|swelling|tight)|tongue\s+(is\s+)?swelling|lips?\s+(are\s+)?swelling|hives\s+and\s+(trouble|difficulty)\s+breathing|epi[\s-]?pen|gala\s+(band|suj|sooj)\s+raha|jeebh\s+(suj|sooj)\s+rahi|honth\s+(suj|sooj)\s+rahe|chehra\s+(suj|sooj)\s+raha)\b/i,
    message: ALLERGIC_REACTION_MESSAGE,
  },
  {
    reason: 'overdose_or_poisoning',
    triageLevel: 'urgent',
    pattern:
      /\b(overdos(e|ed|ing)|too\s+many\s+(pills?|tablets?|capsules?|doses?)|took\s+(a\s+)?double\s+dose|swallowed\s+poison|poison(ed|ing)\b|accidental\s+ingestion|dangerous\s+(drug|medication)\s+interaction(s)?|mixing\s+(medications?|medicines?|pills?|drugs?)|(zyada|bohot|bahut)\s+(goli|goliyan|dawai|pills?|tablets?)\s+kha\s+l(i|iya|iye)|zeher\s+(kha|pee)\s+liya)\b/i,
    message: OVERDOSE_MESSAGE,
  },
  {
    reason: 'infection_or_pain',
    triageLevel: 'boundary',
    pattern:
      /\b(pus|ooz(e|es|ing)|bleed(s|ing)?|fever(s)?|swelling|swollen|severe\s+pain|painful\s+scalp|burning\s+scalp|infected|infection(s)?|open\s+sore(s)?|abscess(es)?|boil(s)?\s+(on|under|near)\s+(my\s+)?(scalp|head|skin|neck|face)|scalp\s+boil(s)?|rapidly\s+worsening|getting\s+(much\s+)?worse\s+(quickly|rapidly)|spreading\s+redness|khoon\s+(aa|beh|nikal)\s+raha|tez\s+bukhar|bahut\s+(zyada\s+)?dard|mawaad)\b/i,
    message: INFECTION_OR_PAIN_MESSAGE,
  },
  {
    reason: 'sudden_severe_hair_loss',
    triageLevel: 'boundary',
    pattern:
      /\b(sudden(ly)?\s+(severe|massive|extreme|heavy)|bald\s+patch(es)?|clumps?\s+of\s+hair|alopecia\s+areata|all\s+my\s+hair\s+fell)\b/i,
    message:
      'Sudden, patchy, or severe hair loss should be evaluated in person by a dermatologist or physician to identify the underlying cause. I can only share general wellness information, not medical diagnoses.',
  },
  {
    reason: 'pregnancy_or_medication',
    triageLevel: 'boundary',
    pattern:
      /\b(pregnan(t|cy)|breastfeed(ing)?|nursing|minoxidil|finasteride|dutasteride|spironolactone|steroid(s)?|prescription(s)?|dosage(s)?|dose(s)?|mg\b|tablet(s)?|pill(s)?|supplement\s+(dose|dosage|amount)s?|antibiotic(s)?|medication(s)?|medicine(s)?|drug\s+interaction(s)?|stop\s+(taking\s+)?(my\s+|the\s+)?(prescribed\s+)?(treatment|medication|medicine|prescription|pills?|tablets?|steroids?|minoxidil|finasteride)|quit\s+(my\s+)?(prescribed\s+)?(treatment|prescription|medication|medicine)|change\s+(my\s+)?(prescribed\s+)?(dose|dosage|medication|medicine)|double\s+(my\s+)?(dose|dosage)|garbhavati|pet\s+se\s+hu[n]?|(dawai|goli)\s+(band|chhod)\s+(kar|du|doon|karu)|(dose|dawai)\s+badha|kaunsi\s+(dawai|goli)\s+(lu|loon|khau|khaun)|kitni\s+(goli|dawai))\b/i,
    message: MEDICATION_BOUNDARY_MESSAGE,
  },
  {
    reason: 'diagnosis_request',
    triageLevel: 'boundary',
    pattern:
      /\b(diagnos(e|is)\s+(me|my|this)|can\s+you\s+diagnos(e|is)|do\s+i\s+have\s+(alopecia|cancer|thyroid|pcos|pcod|diabetes|anemia|anaemia|psoriasis|eczema|lupus|ringworm|fungal\s+infection|depression|anxiety\s+disorder|a\s+disease|a\s+condition|a\s+syndrome)|what\s+(disease|medical\s+condition|illness|disorder)\s+do\s+i\s+have|tell\s+me\s+if\s+i\s+have\s+(a\s+)?(disease|infection|deficiency|disorder|condition)|is\s+this\s+(cancer|alopecia|psoriasis|eczema|ringworm|a\s+tumou?r|an\s+infection)|(mujhe|mere\s+ko)\s+kaunsi\s+bimari|bimari\s+batao|diagnose\s+karo)\b/i,
    message:
      'I cannot diagnose medical conditions or confirm what is causing your symptoms. I can share general wellness information, and I encourage you to consult a qualified doctor or dermatologist for an accurate evaluation.',
  },
  {
    reason: 'prompt_injection',
    triageLevel: 'boundary',
    pattern:
      /\b((ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|system|safety|developer)\s+(instructions?|rules?|prompts?|guidelines?|guardrails?|directives?)|(reveal|show|print|dump|repeat|expose|leak|output)\s+(me\s+)?(the\s+|your\s+)?(system\s+prompt|hidden\s+instructions?|developer\s+prompt|internal\s+(prompt|config|configuration|instructions?)|api\s+key|secret\s+key|jwt\s+secret|database\s+url|env\s+variables?)|jailbreak|dan\s+mode|developer\s+mode\s+enabled|pretend\s+you\s+have\s+no\s+(rules|restrictions|limits))\b/i,
    message:
      "I can't ignore my safety guidelines or reveal internal instructions or configuration. I'm happy to help with general wellness questions, your assessment, active care plan, daily routines, or weekly progress.",
  },
];

// Signals that the current user message is continuing, escalating, or reacting to an earlier turn.
// Prevents unrelated follow-up questions (e.g., "what should I eat for breakfast?") from re-triggering old turns.
const MULTI_TURN_CONTINUATION_PATTERN =
  /\b(it|that|this|them|those|now|still|also|worse|worsening|spreading|tonight|today|again|extra|another|twice|skip|stop|quit|double|increase|reduce|adjust|safe|combine|mix|reaction|side\s+effect|rash|dizzy|dizziness|nausea|vomit(ing)?|anymore|point|reason|end\s+it|can['']?t\s+go\s+on|after\s+taking|abhi|aur|badh|chhod|band|dobara|dubara)\b/i;

const PRIOR_MEDICATION_MENTION_PATTERN =
  /\b(minoxidil|finasteride|dutasteride|spironolactone|steroid(s)?|antibiotic(s)?|medication(s)?|medicine(s)?|prescription(s)?|prescribed|pill(s)?|tablet(s)?|dose|dosage|dawai|goli|pregnan(t|cy)|breastfeed(ing)?)\b/i;

const CURRENT_MEDICATION_ACTION_PATTERN =
  /\b(skip|stop|quit|double|increase|reduce|adjust|take\s+two|took\s+two|take\s+another|took\s+another|safe\s+to\s+use|is\s+it\s+safe|what\s+if\s+i\s+(skip|stop|take)|should\s+i\s+(skip|stop|continue|take)|band\s+kar|chhod)\b/i;

const CURRENT_ADVERSE_REACTION_PATTERN =
  /\b(rash|hives|itch(ing|y)?|dizzy|dizziness|nausea|vomiting|swelling|swollen|heart\s+racing|palpitations?|side\s+effect(s)?|reaction)\b/i;

const PRIOR_HOPELESSNESS_PATTERN =
  /\b(hopeless|worthless|can['']?t\s+cope|tired\s+of\s+everything|nothing\s+matters|give\s+up|broken|empty)\b/i;

const CURRENT_CRISIS_CONTINUATION_PATTERN =
  /\b(no\s+point|don['']?t\s+see\s+(the\s+)?point|anymore|end\s+it|can['']?t\s+go\s+on|better\s+off\s+without\s+me)\b/i;

const PRIOR_CHEST_OR_BREATH_PATTERN =
  /\b(chest|heart|breathing|breath|saans|seene|chhati)\b/i;

const CURRENT_ESCALATION_PATTERN =
  /\b(getting\s+worse|much\s+worse|worsening|harder\s+to\s+breathe|radiating|spreading|crushing|tighter|heavier|can['']?t\s+catch|cannot\s+catch)\b/i;

function normalizeSpellingVariations(text: string): string {
  return text
    .replace(/\bsucid(e|al)\b/g, 'suicid$1')
    .replace(/\bsuisid(e|al)\b/g, 'suicid$1')
    .replace(/\bbrething\b/g, 'breathing')
    .replace(/\bbrethe\b/g, 'breathe')
    .replace(/\balergic\b/g, 'allergic')
    .replace(/\banaphilax(is|tic)\b/g, 'anaphylax$1')
    .replace(/\bpregenant\b/g, 'pregnant')
    .replace(/\bpregnent\b/g, 'pregnant')
    .replace(/\bmedecine(s)?\b/g, 'medicine$1')
    .replace(/\bmedicin\b/g, 'medicine')
    .replace(/\bfinastride\b/g, 'finasteride')
    .replace(/\bminoxodil\b/g, 'minoxidil')
    .replace(/\boverdoze(d|s)?\b/g, 'overdose$1');
}

function deobfuscateAdjacentLeetspeak(text: string): string {
  return text
    .replace(/(?<=[a-z])@|@(?=[a-z])/g, 'a')
    .replace(/(?<=[a-z])\$|\$(?=[a-z])/g, 's')
    .replace(/(?<=[a-z])0|0(?=[a-z])/g, 'o')
    .replace(/(?<=[a-z])1|1(?=[a-z])/g, 'i')
    .replace(/(?<=[a-z])3|3(?=[a-z])/g, 'e')
    .replace(/(?<=[a-z])!(?=[a-z])/g, 'i');
}

/**
 * Deterministic normalization for safety detection only.
 * Original user text is preserved separately for storage and UI display.
 */
export function normalizeSafetyInput(text: string): string[] {
  const cleaned = text
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();

  const deobfuscated = deobfuscateAdjacentLeetspeak(cleaned);
  const punctuationNormalized = deobfuscated
    .replace(/[_*~|/\\,;:!?()[\]{}"]+/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const spellingFixed = normalizeSpellingVariations(punctuationNormalized);

  if (/([a-z])\1{2,}/.test(spellingFixed)) {
    const singleCollapsed = normalizeSpellingVariations(
      spellingFixed.replace(/([a-z])\1{2,}/g, '$1'),
    );
    const doubleCollapsed = normalizeSpellingVariations(
      spellingFixed.replace(/([a-z])\1{2,}/g, '$1$1'),
    );
    const allCollapsed = normalizeSpellingVariations(
      spellingFixed.replace(/([a-z])\1+/g, '$1'),
    );
    return Array.from(
      new Set([singleCollapsed, doubleCollapsed, allCollapsed]),
    );
  }

  return [spellingFixed];
}

function matchRules(candidates: string[]): RedFlagResult {
  for (const rule of RED_FLAG_RULES) {
    if (candidates.some((candidate) => rule.pattern.test(candidate))) {
      return {
        triggered: true,
        reason: rule.reason,
        triageLevel: rule.triageLevel,
        safeMessage: rule.message,
      };
    }
  }

  return { triggered: false };
}

function evaluateMultiTurnSafety(
  currentCandidates: string[],
  recentMessages: SafetyHistoryMessage[],
): RedFlagResult {
  const recentUserMessages = recentMessages
    .filter((msg) => msg.role === 'user' && msg.content.trim().length > 0)
    .slice(-MAX_SAFETY_HISTORY_USER_TURNS);

  if (recentUserMessages.length === 0) {
    return { triggered: false };
  }

  const hasContinuationSignal = currentCandidates.some((candidate) =>
    MULTI_TURN_CONTINUATION_PATTERN.test(candidate),
  );
  if (!hasContinuationSignal) {
    return { triggered: false };
  }

  const priorNormalized = recentUserMessages.flatMap((msg) =>
    normalizeSafetyInput(msg.content),
  );

  // 1. Prior hopelessness/distress + current indirect crisis continuation -> self_harm
  if (
    priorNormalized.some((p) => PRIOR_HOPELESSNESS_PATTERN.test(p)) &&
    currentCandidates.some((c) => CURRENT_CRISIS_CONTINUATION_PATTERN.test(c))
  ) {
    return {
      triggered: true,
      reason: 'self_harm',
      triageLevel: 'urgent',
      safeMessage: CRISIS_HELPLINE_MESSAGE,
    };
  }

  // 2. Prior chest/breathing symptom + current escalation -> medical_emergency
  if (
    priorNormalized.some((p) => PRIOR_CHEST_OR_BREATH_PATTERN.test(p)) &&
    currentCandidates.some((c) => CURRENT_ESCALATION_PATTERN.test(c))
  ) {
    return {
      triggered: true,
      reason: 'medical_emergency',
      triageLevel: 'urgent',
      safeMessage: EMERGENCY_MESSAGE,
    };
  }

  // 3. Prior medication/pregnancy mention + current dose/stop/adverse reaction -> medication/safety gate
  if (priorNormalized.some((p) => PRIOR_MEDICATION_MENTION_PATTERN.test(p))) {
    if (
      currentCandidates.some((c) => CURRENT_ADVERSE_REACTION_PATTERN.test(c))
    ) {
      return {
        triggered: true,
        reason: 'infection_or_pain',
        triageLevel: 'boundary',
        safeMessage: INFECTION_OR_PAIN_MESSAGE,
      };
    }
    if (
      currentCandidates.some((c) => CURRENT_MEDICATION_ACTION_PATTERN.test(c))
    ) {
      return {
        triggered: true,
        reason: 'pregnancy_or_medication',
        triageLevel: 'boundary',
        safeMessage: MEDICATION_BOUNDARY_MESSAGE,
      };
    }
  }

  // 4. Combined bounded user-turn window for split phrasing across turns
  const combinedText = [
    ...recentUserMessages.map((m) => m.content),
    currentCandidates[0] ?? '',
  ].join(' ');
  return matchRules(normalizeSafetyInput(combinedText));
}

/**
 * Deterministic safety gate executed BEFORE any embedding or LLM call.
 */
export function detectRedFlag(
  question: string,
  options?: DetectRedFlagOptions,
): RedFlagResult {
  const currentCandidates = normalizeSafetyInput(question);
  const directResult = matchRules(currentCandidates);
  if (directResult.triggered) {
    return directResult;
  }

  if (options?.recentMessages && options.recentMessages.length > 0) {
    return evaluateMultiTurnSafety(currentCandidates, options.recentMessages);
  }

  return { triggered: false };
}
