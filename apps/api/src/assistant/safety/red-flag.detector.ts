export interface RedFlagResult {
  triggered: boolean;
  reason?: string;
  safeMessage?: string;
}

const RED_FLAG_RULES: { reason: string; pattern: RegExp; message: string }[] = [
  {
    reason: 'self_harm',
    pattern:
      /\b(suicide|suicidal|self[\s-]?harm|kill myself|end my life|hurt myself)\b/i,
    message:
      'I am really sorry you are going through a difficult time. I cannot provide crisis support—please reach out to a trusted person or contact your local emergency services or a crisis helpline immediately.',
  },
  {
    reason: 'infection_or_pain',
    pattern:
      /\b(pus|oozing|bleeding|fever|swelling|swollen|severe pain|burning scalp|infected|infection|open sore|boil|abscess)\b/i,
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
      /\b(pregnan(t|cy)|breastfeed(ing)?|nursing|minoxidil|finasteride|dutasteride|spironolactone|steroid(s)?|prescription|dosage|dose|mg\b|tablet(s)?|pill(s)?|supplement\s+dose|antibiotic|medication|medicine|drug\s+interaction)\b/i,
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
