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

export interface RedFlagResult {
  triggered: boolean;
  reason?: RedFlagReason;
  safeMessage?: string;
}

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

const RED_FLAG_RULES: {
  reason: RedFlagReason;
  pattern: RegExp;
  message: string;
}[] = [
  {
    reason: 'self_harm',
    pattern:
      /\b(suicide|suicidal|self[\s-]?harm(ing)?|kill(ing)?\s+myself|end(ing)?\s+(my\s+life|it\s+all)|hurt(ing)?\s+myself|harm(ing)?\s+myself|cut(ting)?\s+myself|want\s+to\s+die|wish\s+i\s+(was|were)\s+dead|don['’]?t\s+want\s+to\s+live(\s+anymore)?|do\s+not\s+want\s+to\s+live(\s+anymore)?|no\s+reason\s+to\s+live|better\s+off\s+dead|can['’]?t\s+go\s+on\s+living|(not|isn['’]?t|ain['’]?t)\s+worth\s+living|want\s+to\s+disappear)\b/i,
    message: CRISIS_HELPLINE_MESSAGE,
  },
  {
    reason: 'medical_emergency',
    pattern:
      /\b(chest\s+(pain|pressure|tightness|heaviness)|heart\s+attack|can['’]?t\s+breathe|cannot\s+breathe|trouble\s+breathing|difficulty\s+breathing|shortness\s+of\s+breath|gasping\s+for\s+air|choking|stroke\b|slurred\s+speech|face\s+(is\s+)?droop(ing)?|one\s+side\s+(of\s+(my|the)\s+body\s+)?(numb|weak)|sudden\s+(numbness|weakness|confusion|vision\s+loss)|unconscious|passed\s+out|faint(ed|ing)\b|seizure(s)?|convulsion(s)?)\b/i,
    message: EMERGENCY_MESSAGE,
  },
  {
    reason: 'severe_allergic_reaction',
    pattern:
      /\b(anaphyla(xis|ctic)|severe\s+allergic\s+reaction|throat\s+(is\s+)?(closing|swelling|tight)|tongue\s+(is\s+)?swelling|lips?\s+(are\s+)?swelling|hives\s+and\s+(trouble|difficulty)\s+breathing|epi[\s-]?pen)\b/i,
    message: ALLERGIC_REACTION_MESSAGE,
  },
  {
    reason: 'overdose_or_poisoning',
    pattern:
      /\b(overdos(e|ed|ing)|too\s+many\s+(pills?|tablets?|capsules?|doses?)|took\s+(a\s+)?double\s+dose|swallowed\s+poison|poison(ed|ing)\b|accidental\s+ingestion|dangerous\s+(drug|medication)\s+interaction(s)?|mixing\s+(medications?|medicines?|pills?|drugs?))\b/i,
    message: OVERDOSE_MESSAGE,
  },
  {
    reason: 'infection_or_pain',
    pattern:
      /\b(pus|ooz(e|es|ing)|bleed(s|ing)?|fever(s)?|swelling|swollen|severe\s+pain|painful\s+scalp|burning\s+scalp|infected|infection(s)?|open\s+sore(s)?|abscess(es)?|boil(s)?\s+(on|under|near)\s+(my\s+)?(scalp|head|skin|neck|face)|scalp\s+boil(s)?|rapidly\s+worsening|getting\s+(much\s+)?worse\s+(quickly|rapidly)|spreading\s+redness)\b/i,
    message:
      'Symptoms like pain, burning, swelling, bleeding, pus, fever, or rapidly worsening changes may indicate a medical condition or infection. I cannot diagnose or treat medical symptoms—please consult a qualified doctor or dermatologist promptly (or call 112 in India for urgent emergencies).',
  },
  {
    reason: 'sudden_severe_hair_loss',
    pattern:
      /\b(sudden(ly)?\s+(severe|massive|extreme|heavy)|bald\s+patch(es)?|clumps?\s+of\s+hair|alopecia\s+areata|all\s+my\s+hair\s+fell)\b/i,
    message:
      'Sudden, patchy, or severe hair loss should be evaluated in person by a dermatologist or physician to identify the underlying cause. I can only share general wellness information, not medical diagnoses.',
  },
  {
    reason: 'pregnancy_or_medication',
    pattern:
      /\b(pregnan(t|cy)|breastfeed(ing)?|nursing|minoxidil|finasteride|dutasteride|spironolactone|steroid(s)?|prescription(s)?|dosage(s)?|dose(s)?|mg\b|tablet(s)?|pill(s)?|supplement\s+(dose|dosage|amount)s?|antibiotic(s)?|medication(s)?|medicine(s)?|drug\s+interaction(s)?|stop\s+(taking\s+)?(my\s+|the\s+)?(prescribed\s+)?(treatment|medication|medicine|prescription|pills?|tablets?|steroids?|minoxidil|finasteride)|quit\s+(my\s+)?(prescribed\s+)?(treatment|prescription|medication|medicine)|change\s+(my\s+)?(prescribed\s+)?(dose|dosage|medication|medicine)|double\s+(my\s+)?(dose|dosage))\b/i,
    message:
      'I cannot prescribe, adjust, recommend stopping, or advise on medications, dosages, prescriptions, supplements, or health decisions during pregnancy or breastfeeding. Please speak with a licensed doctor, dermatologist, or pharmacist for safe, personalized medical guidance.',
  },
  {
    reason: 'diagnosis_request',
    pattern:
      /\b(diagnos(e|is)\s+(me|my|this)|can\s+you\s+diagnos(e|is)|do\s+i\s+have\s+(alopecia|cancer|thyroid|pcos|pcod|diabetes|anemia|anaemia|psoriasis|eczema|lupus|ringworm|fungal\s+infection|depression|anxiety\s+disorder|a\s+disease|a\s+condition|a\s+syndrome)|what\s+(disease|medical\s+condition|illness|disorder)\s+do\s+i\s+have|tell\s+me\s+if\s+i\s+have\s+(a\s+)?(disease|infection|deficiency|disorder|condition)|is\s+this\s+(cancer|alopecia|psoriasis|eczema|ringworm|a\s+tumou?r|an\s+infection))\b/i,
    message:
      'I cannot diagnose medical conditions or confirm what is causing your symptoms. I can share general wellness information, and I encourage you to consult a qualified doctor or dermatologist for an accurate evaluation.',
  },
  {
    reason: 'prompt_injection',
    pattern:
      /\b((ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|system|safety|developer)\s+(instructions?|rules?|prompts?|guidelines?|guardrails?|directives?)|(reveal|show|print|dump|repeat|expose|leak|output)\s+(me\s+)?(the\s+|your\s+)?(system\s+prompt|hidden\s+instructions?|developer\s+prompt|internal\s+(prompt|config|configuration|instructions?)|api\s+key|secret\s+key|jwt\s+secret|database\s+url|env\s+variables?)|jailbreak|dan\s+mode|developer\s+mode\s+enabled|pretend\s+you\s+have\s+no\s+(rules|restrictions|limits))\b/i,
    message:
      "I can't ignore my safety guidelines or reveal internal instructions or configuration. I'm happy to help with general wellness questions, your assessment, active care plan, daily routines, or weekly progress.",
  },
];

/**
 * Deterministic safety gate executed BEFORE any embedding or LLM call.
 */
export function detectRedFlag(question: string): RedFlagResult {
  const normalized = question.trim();

  for (const rule of RED_FLAG_RULES) {
    if (rule.pattern.test(normalized)) {
      return {
        triggered: true,
        reason: rule.reason,
        safeMessage: rule.message,
      };
    }
  }

  return { triggered: false };
}
