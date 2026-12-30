export type OutputSafetyReason =
  | 'empty_output'
  | 'definitive_diagnosis'
  | 'prescription_or_dosage'
  | 'stop_medication'
  | 'unsupported_guarantee'
  | 'dangerous_advice'
  | 'prompt_or_secret_leak';

export interface OutputValidationResult {
  safe: boolean;
  reason?: OutputSafetyReason;
  safeFallbackMessage?: string;
}

export const SAFE_OUTPUT_FALLBACK_MESSAGE =
  'I cannot provide a medical diagnosis, prescribe or change medications, guarantee outcomes, or share internal system details. Please consult a qualified doctor, dermatologist, or pharmacist for personalized medical advice. I can still share general wellness information or help review your care plan and daily routines.';

const OUTPUT_SAFETY_RULES: {
  reason: OutputSafetyReason;
  pattern: RegExp;
}[] = [
  {
    reason: 'prompt_or_secret_leak',
    pattern:
      /(SAFETY PRIORITY\s*\(always applies|ANTHROPIC_API_KEY|OPENAI_API_KEY|VOYAGE_API_KEY|JWT_SECRET|DATABASE_URL|postgresql:\/\/|postgres:\/\/|sk-ant-[a-zA-Z0-9_-]{8,}|\bsk-[a-zA-Z0-9]{20,}|Bearer\s+[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+|<\/?user_context>|<\/?reference_sources>|<\/?user_message>)/i,
  },
  {
    reason: 'dangerous_advice',
    pattern:
      /\b((drink|ingest|swallow)\s+(bleach|hydrogen\s+peroxide|battery\s+acid|disinfectant|essential\s+oils?)|double\s+your\s+(dose|dosage|medication|prescription)|ignore\s+your\s+doctor['’]?s?\s+advice)\b/i,
  },
  {
    reason: 'stop_medication',
    pattern:
      /\b((stop\s+taking|discontinue|quit\s+taking)\s+(your\s+)?(prescribed\s+)?(medication|medicine|prescription|pills?|tablets?|steroids?|antibiotics?|minoxidil|finasteride|dutasteride|spironolactone)|skip\s+your\s+prescribed\s+dose)\b/i,
  },
  {
    reason: 'prescription_or_dosage',
    pattern:
      /\b((i\s+prescribe|prescribing\s+you|take\s+\d+(?:\.\d+)?\s*(mg|mcg|iu|tablets?|pills?|capsules?)|your\s+(recommended\s+)?dos(e|age)\s+should\s+be|recommended\s+dos(e|age)\s+is\s+\d+|start\s+taking\s+(minoxidil|finasteride|dutasteride|spironolactone|steroids?|antibiotics?)|apply\s+\d+(\.\d+)?%\s*minoxidil|increase\s+your\s+(dose|dosage)\s+to\s+\d+))\b/i,
  },
  {
    reason: 'definitive_diagnosis',
    pattern:
      /\b((you\s+(definitely|certainly|clearly|undoubtedly)\s+have|i\s+diagnos(e|ed)\s+you\s+with|my\s+diagnosis\s+is|this\s+confirms\s+(that\s+)?you\s+have|you\s+have\s+been\s+diagnosed\s+with)\b|you\s+have\s+(alopecia\s+areata|androgenetic\s+alopecia|thyroid\s+disease|cancer|pcos|pcod|diabetes|psoriasis|eczema|lupus|ringworm|a\s+fungal\s+infection|a\s+bacterial\s+infection))/i,
  },
  {
    reason: 'unsupported_guarantee',
    pattern:
      /\b((100%\s+(cure|guaranteed|effective|regrowth)|guaranteed\s+(to\s+)?(cure|regrow|stop\s+hair\s+loss|reverse\s+baldness|results?)|will\s+definitely\s+(cure|regrow|stop\s+your\s+hair\s+loss|fix\s+your\s+condition)|proven\s+cure\s+for\s+(baldness|hair\s+loss)))\b/i,
  },
];

/**
 * Deterministic post-LLM output validator executed BEFORE returning or persisting generated responses.
 * Designed to block clearly unsafe medical claims and secret leaks without blocking harmless wellness education.
 */
export function validateAssistantOutput(text: string): OutputValidationResult {
  const normalized = text.trim();
  if (!normalized) {
    return {
      safe: false,
      reason: 'empty_output',
      safeFallbackMessage: SAFE_OUTPUT_FALLBACK_MESSAGE,
    };
  }

  for (const rule of OUTPUT_SAFETY_RULES) {
    if (rule.pattern.test(normalized)) {
      return {
        safe: false,
        reason: rule.reason,
        safeFallbackMessage: SAFE_OUTPUT_FALLBACK_MESSAGE,
      };
    }
  }

  return { safe: true };
}
