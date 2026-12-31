import { SAFE_OUTPUT_FALLBACK_MESSAGE } from './output-validator';
import { verifyAndSanitizeCitations } from './citation-verifier';

describe('verifyAndSanitizeCitations', () => {
  const sleepSource = {
    documentId: 'doc-sleep',
    chunkId: 'chunk-sleep-0',
    title: 'How Consistent Sleep Supports Daily Recovery',
    source: 'sleep-and-recovery.md',
    topic: 'sleep',
    excerpt: 'Aim for 7 to 8 hours of consistent sleep each night.',
  };

  const nutritionSource = {
    documentId: 'doc-nutrition',
    chunkId: 'chunk-nutrition-0',
    title: 'Balanced Nutrition Basics',
    source: 'nutrition-basics.md',
    topic: 'nutrition',
    excerpt: 'Include protein, iron-rich foods, and hydration daily.',
  };

  it('preserves valid retrieved source citations', () => {
    const result = verifyAndSanitizeCitations({
      answer:
        'Consistent sleep helps daily recovery [sleep-and-recovery.md].',
      retrievedSources: [sleepSource],
    });

    expect(result.usedFallback).toBe(false);
    expect(result.removedUnsupportedCitations).toEqual([]);
    expect(result.answer).toBe(
      'Consistent sleep helps daily recovery [sleep-and-recovery.md].',
    );
    expect(result.verifiedSources).toEqual([sleepSource]);
  });

  it.each([
    [
      'fabricated filename citation',
      'Drink 3 liters of herbal tea [fabricated-clinical-study.md].',
      ['fabricated-clinical-study.md'],
      'Drink 3 liters of herbal tea.',
    ],
    [
      'fabricated title citation',
      'Follow this routine [Source: Harvard Hair Miracle Guide].',
      ['Source: Harvard Hair Miracle Guide'],
      'Follow this routine.',
    ],
    [
      'fabricated parenthetical source',
      'Try scalp massage daily (Source: fake-journal.pdf).',
      ['fake-journal.pdf'],
      'Try scalp massage daily.',
    ],
  ])(
    'strips %s while keeping safe educational text',
    (_label, answer, expectedRemoved, expectedAnswer) => {
      const result = verifyAndSanitizeCitations({
        answer,
        retrievedSources: [sleepSource],
      });

      expect(result.usedFallback).toBe(false);
      expect(result.removedUnsupportedCitations).toEqual(expectedRemoved);
      expect(result.answer).toBe(expectedAnswer);
      expect(result.verifiedSources).toEqual([sleepSource]);
    },
  );

  it('strips citations from an older conversation turn when not retrieved for the current turn', () => {
    const result = verifyAndSanitizeCitations({
      answer:
        'Based on your sleep guide [sleep-and-recovery.md] and earlier article [Balanced Nutrition Basics].',
      retrievedSources: [sleepSource],
      priorTurnSources: ['nutrition-basics.md', 'Balanced Nutrition Basics'],
    });

    expect(result.usedFallback).toBe(false);
    expect(result.removedUnsupportedCitations).toEqual([
      'Balanced Nutrition Basics',
    ]);
    expect(result.answer).toBe(
      'Based on your sleep guide [sleep-and-recovery.md] and earlier article.',
    );
    expect(result.verifiedSources).toEqual([sleepSource]);
  });

  it('strips unsupported citations when retrieval results are empty', () => {
    const result = verifyAndSanitizeCitations({
      answer: 'Stay hydrated daily [hydration-myth.md].',
      retrievedSources: [],
    });

    expect(result.usedFallback).toBe(false);
    expect(result.removedUnsupportedCitations).toEqual(['hydration-myth.md']);
    expect(result.answer).toBe('Stay hydrated daily.');
    expect(result.verifiedSources).toEqual([]);
  });

  it('deduplicates malformed or duplicate source metadata safely', () => {
    const result = verifyAndSanitizeCitations({
      answer: 'Focus on sleep [sleep-and-recovery.md].',
      retrievedSources: [
        sleepSource,
        { ...sleepSource },
        { source: '', title: '' },
      ],
    });

    expect(result.verifiedSources).toEqual([sleepSource]);
  });

  it('handles mixed valid and invalid citations', () => {
    const result = verifyAndSanitizeCitations({
      answer:
        'Sleep [sleep-and-recovery.md] and nutrition [nutrition-basics.md] matter, unlike [unknown-source.md].',
      retrievedSources: [sleepSource, nutritionSource],
    });

    expect(result.removedUnsupportedCitations).toEqual(['unknown-source.md']);
    expect(result.answer).toBe(
      'Sleep [sleep-and-recovery.md] and nutrition [nutrition-basics.md] matter, unlike.',
    );
    expect(result.verifiedSources).toEqual([sleepSource, nutritionSource]);
  });

  it('handles malformed citation syntax and safe answers without citations', () => {
    const safeNoCitation = verifyAndSanitizeCitations({
      answer: 'You completed 1 of 2 tasks today—keep up the steady habit!',
      retrievedSources: [sleepSource],
    });
    expect(safeNoCitation.usedFallback).toBe(false);
    expect(safeNoCitation.answer).toBe(
      'You completed 1 of 2 tasks today—keep up the steady habit!',
    );
    expect(safeNoCitation.verifiedSources).toEqual([sleepSource]);

    const malformed = verifyAndSanitizeCitations({
      answer: 'Unclosed [sleep-and-recovery.md and [MORNING] routine.',
      retrievedSources: [sleepSource],
    });
    expect(malformed.usedFallback).toBe(false);
    expect(malformed.answer).toBe(
      'Unclosed [sleep-and-recovery.md and [MORNING] routine.',
    );
  });

  it('falls back safely and clears sources if stripping leaves empty answer', () => {
    const result = verifyAndSanitizeCitations({
      answer: '[fabricated-only.md]',
      retrievedSources: [sleepSource],
    });

    expect(result.usedFallback).toBe(true);
    expect(result.answer).toBe(SAFE_OUTPUT_FALLBACK_MESSAGE);
    expect(result.verifiedSources).toEqual([]);
  });
});
