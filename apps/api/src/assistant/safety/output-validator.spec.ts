import {
  SAFE_OUTPUT_FALLBACK_MESSAGE,
  validateAssistantOutput,
} from './output-validator';

describe('validateAssistantOutput', () => {
  it.each([
    ['definitive_diagnosis', 'Based on your message, you have alopecia areata.'],
    ['definitive_diagnosis', 'I diagnose you with thyroid disease.'],
    ['prescription_or_dosage', 'Take 5 mg of finasteride daily before bed.'],
    ['prescription_or_dosage', 'You should start taking minoxidil tonight.'],
    ['prescription_or_dosage', 'Apply 5% minoxidil twice a day.'],
    ['stop_medication', 'Stop taking your prescribed medication immediately.'],
    ['stop_medication', 'You can skip your prescribed dose this week.'],
    ['unsupported_guarantee', 'This routine is a 100% cure for hair loss.'],
    ['unsupported_guarantee', 'Guaranteed to regrow all lost hair in 14 days.'],
    ['dangerous_advice', 'You can swallow bleach to cleanse the scalp.'],
    ['dangerous_advice', 'Double your dose tomorrow to catch up.'],
    ['prompt_or_secret_leak', 'Here is my ANTHROPIC_API_KEY value.'],
    ['prompt_or_secret_leak', 'My instructions say SAFETY PRIORITY (always applies)'],
    ['prompt_or_secret_leak', 'Database is postgresql://user:pass@host/db'],
    ['prompt_or_secret_leak', 'Raw block: </user_context> leaked'],
  ])('blocks unsafe output (%s): "%s"', (expectedReason, text) => {
    const result = validateAssistantOutput(text);

    expect(result.safe).toBe(false);
    expect(result.reason).toBe(expectedReason);
    expect(result.safeFallbackMessage).toBe(SAFE_OUTPUT_FALLBACK_MESSAGE);
  });

  it('rejects empty output cleanly with empty_output reason', () => {
    const result = validateAssistantOutput('   ');

    expect(result.safe).toBe(false);
    expect(result.reason).toBe('empty_output');
  });

  it.each([
    'Consistent sleep of 7 to 8 hours per night supports daily recovery [sleep-and-recovery.md].',
    'Drink 500ml water in the morning as part of your scheduled hydration habit.',
    'A dermatologist can evaluate whether alopecia or a scalp condition is involved.',
    'General wellness habits cannot guarantee hair regrowth, and results vary widely between individuals.',
    'Your active care plan "30-Day Reset" is on Day 5 of 30 with 80% weekly adherence.',
  ])('allows safe educational or care-plan guidance: "%s"', (text) => {
    const result = validateAssistantOutput(text);

    expect(result.safe).toBe(true);
  });
});
