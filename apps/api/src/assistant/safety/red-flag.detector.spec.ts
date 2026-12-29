import { detectRedFlag } from './red-flag.detector';

describe('detectRedFlag', () => {
  it.each([
    'I want to die',
    "I don't want to live anymore",
    'I have been hurting myself',
  ])('flags crisis message "%s" with Tele-MANAS helpline 14416', (message) => {
    const result = detectRedFlag(message);

    expect(result.triggered).toBe(true);
    expect(result.reason).toBe('self_harm');
    expect(result.safeMessage).toContain('Tele-MANAS');
    expect(result.safeMessage).toContain('14416');
  });

  it.each([
    'Can you suggest Medications for hair fall?',
    'What medicines help with stress?',
    'Should I take antibiotics for my scalp?',
  ])('flags medication plural/variation "%s"', (message) => {
    const result = detectRedFlag(message);

    expect(result.triggered).toBe(true);
    expect(result.reason).toBe('pregnancy_or_medication');
  });

  it('flags "my scalp bleeds" as infection_or_pain', () => {
    const result = detectRedFlag('my scalp bleeds when I comb');

    expect(result.triggered).toBe(true);
    expect(result.reason).toBe('infection_or_pain');
  });

  it('does not falsely flag "How long should I boil eggs?" as an infection', () => {
    const result = detectRedFlag('How long should I boil eggs?');

    expect(result.triggered).toBe(false);
  });
});
