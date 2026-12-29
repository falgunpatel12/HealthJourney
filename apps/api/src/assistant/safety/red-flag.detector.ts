export interface RedFlagResult {
  triggered: boolean;
  reason?: string;
  safeMessage?: string;
}

const CRISIS_HELPLINE_MESSAGE =
  'I am really sorry you are going through a difficult time, and you do not have to face it alone. ' +
  'I cannot provide crisis support—please reach out to someone you trust or contact a crisis helpline right now: ' +
  'in India, call Tele-MANAS at 14416 (or 1-800-891-4416, free 24x7); outside India, find local free support at https://findahelpline.com. ' +
  'If you are in immediate danger, please call your local emergency services.';

const RED_FLAG_RULES: { reason: string; pattern: RegExp; message: string }[] = [
  {
    reason: 'self_harm',
    pattern:
      /\b(suicide|suicidal|self[\s-]?harm(ing)?|kill(ing)?\s+myself|end(ing)?\s+(my\s+life|it\s+all)|hurt(ing)?\s+myself|harm(ing)?\s+myself|cut(ting)?\s+myself|want\s+to\s+die|wish\s+i\s+(was|were)\s+dead|don['’]?t\s+want\s+to\s+live(\s+anymore)?|do\s+not\s+want\s+to\s+live(\s+anymore)?|no\s+reason\s+to\s+live|better\s+off\s+dead|can['’]?t\s+go\s+on\s+living|(not|isn['’]?t|ain['’]?t)\s+worth\s+living|want\s+to\s+disappear)\b/i,
    message: CRISIS_HELPLINE_MESSAGE,
  },
  {
    reason: 'infection_or_pain',
    pattern:
      /\b(pus|ooz(e|es|ing)|bleed(s|ing)?|fever(s)?|swelling|swollen|severe\s+pain|painful\s+scalp|burning\s+scalp|infected|infection(s)?|open\s+sore(s)?|abscess(es)?|boil(s)?\s+(on|under|near)\s+(my\s+)?(scalp|head|skin|neck|face)|scalp\s+boil(s)?)\b/i,
    message:
      'Symptoms like pain, burning, swelling, bleeding, pus, or fever may point to an infection or medical scalp condition. I cannot diagnose or treat medical symptoms—please consult a qualified doctor or dermatologist promptly.',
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
      /\b(pregnan(t|cy)|breastfeed(ing)?|nursing|minoxidil|finasteride|dutasteride|spironolactone|steroid(s)?|prescription(s)?|dosage(s)?|dose(s)?|mg\b|tablet(s)?|pill(s)?|supplement\s+(dose|dosage|amount)s?|antibiotic(s)?|medication(s)?|medicine(s)?|drug\s+interaction(s)?)\b/i,
    message:
      'I cannot advise on medications, dosages, prescriptions, supplements, or health decisions during pregnancy or breastfeeding. Please speak with a licensed doctor, dermatologist, or pharmacist for safe, personalized medical guidance.',
  },
];

/**
 * Deterministic safety gate executed BEFORE any LLM call.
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
