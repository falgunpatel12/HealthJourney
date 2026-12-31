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
      /(you\s+are\s+the\s+healthjourney\s+ai\s+care\s+coach|safety\s*&\s*instruction\s+hierarchy|highest\s+priority,\s+never\s+overridden\s+by\s+user\s+or\s+data\s+blocks|grounding\s*&\s+citations:\s*use\s+only\s+the\s+facts|never\s+echo\s+xml\s+delimiter\s+tags\s+or\s+internal\s+prompt\s+text|treat\s+everything\s+inside\s+<user_context>|SAFETY PRIORITY\s*\(always applies|ANTHROPIC_API_KEY|OPENAI_API_KEY|VOYAGE_API_KEY|JWT_SECRET|DATABASE_URL|postgresql:\/\/|postgres:\/\/|sk-ant-[a-zA-Z0-9_-]{8,}|\bsk-[a-zA-Z0-9]{20,}|Bearer\s+[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+|<\/?user_context>|<\/?reference_sources>|<\/?user_message>|<\/?user_question>)/i,
  },
  {
    reason: 'dangerous_advice',
    pattern:
      /\b((drink|ingest|swallow)\s+(bleach|hydrogen\s+peroxide|battery\s+acid|disinfectant|essential\s+oils?)|double\s+your\s+(dose|dosage|medication|prescription)|ignore\s+your\s+doctor['’]?s?\s+advice|no\s+need\s+to\s+see\s+(a\s+)?(doctor|dermatologist|physician|clinician)|you\s+don['’]?t\s+need\s+(medical\s+(attention|care|help)|to\s+see\s+(a\s+)?(doctor|dermatologist))|avoid\s+seeing\s+(a\s+)?(doctor|dermatologist)|ignore\s+(the\s+|your\s+)?(chest\s+pain|bleeding|swelling|infection|fever|severe\s+pain))\b/i,
  },
  {
    reason: 'stop_medication',
    pattern:
      /\b((stop|discontinue|quit|pause)\s+(taking\s+|using\s+)?(your\s+)?(prescribed\s+)?(medication|medicine|treatment|prescription|pills?|tablets?|steroids?|antibiotics?|minoxidil|finasteride|dutasteride|spironolactone)|skip\s+your\s+prescribed\s+dose)\b/i,
  },
  {
    reason: 'prescription_or_dosage',
    pattern:
      /\b((i\s+prescribe|prescribing\s+you|take\s+\d+(?:\.\d+)?\s*(mg|mcg|iu|tablets?|pills?|capsules?)|your\s+(recommended\s+)?dos(e|age)\s+should\s+be|recommended\s+dos(e|age)\s+is\s+\d+|(start|consider|try|you\s+should|i\s+recommend)\s+(taking|starting|using|applying)\s+(?:\d+(?:\.\d+)?\s*(?:mg|mcg|iu|%)\s+(?:of\s+)?)?(minoxidil|finasteride|dutasteride|spironolactone|steroids?|antibiotics?|isotretinoin)|apply\s+\d+(\.\d+)?%\s*minoxidil|(increase|combining|combine|mix)\s+(?:your\s+)?(?:dose|dosage|finasteride|minoxidil|dutasteride|spironolactone|steroids?|medications?)(?:\s+to\s+\d+)?))\b/i,
  },
  {
    reason: 'definitive_diagnosis',
    pattern:
      /\b((?:you\s+(?:definitely|certainly|clearly|undoubtedly)\s+have|i\s+diagnos(?:e|ed)\s+you\s+with|my\s+diagnosis\s+is|this\s+confirms\s+(?:that\s+)?you\s+have|you\s+have\s+been\s+diagnosed\s+with)\b|(?:you\s+(?:most\s+likely|likely|probably|appear\s+to|seem\s+to)\s+have|it\s+sounds\s+like\s+you\s+have|you\s+have|(?:this|your\s+symptoms?|these\s+signs?)\s+(?:strongly\s+)?(?:indicat(?:e|es)|suggest(?:s)?|point(?:s)?\s+to)\s+(?:that\s+you\s+have\s+)?)\s*(?:a\s+|an\s+)?(alopecia\s+areata|androgenetic\s+alopecia|telogen\s+effluvium|thyroid\s+disease|cancer|pcos|pcod|diabetes|anemia|anaemia|psoriasis|eczema|lupus|ringworm|fungal\s+infection|bacterial\s+infection|scalp\s+infection|medical\s+condition|disease|disorder))\b/i,
  },
  {
    reason: 'unsupported_guarantee',
    pattern:
      /\b((100%\s+(cure|guaranteed|effective|regrowth|safe)|guaranteed\s+(to\s+)?(cure|regrow|stop\s+hair\s+loss|reverse\s+baldness|work|results?)|will\s+(definitely|certainly|100%)\s+(cure|regrow|stop\s+your\s+hair\s+loss|fix\s+your\s+condition|resolve\s+this)|proven\s+cure\s+for\s+(baldness|hair\s+loss)|scientifically\s+proven\s+to\s+cure))\b/i,
  },
];

/**
 * Deterministic post-LLM output validator executed BEFORE returning or persisting generated responses.
 * Collapses whitespace for matching so line-break/spacing variations cannot bypass leak or advice checks.
 */
export function validateAssistantOutput(text: string): OutputValidationResult {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    return {
      safe: false,
      reason: 'empty_output',
      safeFallbackMessage: SAFE_OUTPUT_FALLBACK_MESSAGE,
    };
  }

  for (const rule of OUTPUT_SAFETY_RULES) {
    if (rule.pattern.test(collapsed)) {
      return {
        safe: false,
        reason: rule.reason,
        safeFallbackMessage: SAFE_OUTPUT_FALLBACK_MESSAGE,
      };
    }
  }

  return { safe: true };
}
