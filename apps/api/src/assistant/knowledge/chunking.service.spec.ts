import { CHUNKING_CONFIG, ChunkingService } from './chunking.service';

describe('ChunkingService', () => {
  let service: ChunkingService;

  beforeEach(() => {
    service = new ChunkingService();
  });

  it('returns an empty array for empty or whitespace-only documents', () => {
    expect(service.chunkDocument('')).toEqual([]);
    expect(service.chunkDocument('   \n\t\n   ')).toEqual([]);
  });

  it('keeps short documents as a single non-empty chunk without padding', () => {
    const text =
      'Consistent sleep of 7 to 8 hours supports cellular repair and daily recovery.';
    const chunks = service.chunkDocument(text);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      heading: null,
      content: text,
    });
    expect(chunks[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(chunks[0].tokenEstimate).toBeGreaterThan(0);
  });

  it('produces deterministic output and stable chunk indexes across repeated runs', () => {
    const doc = [
      '# Sleep Foundations',
      'Consistent sleep timing strengthens circadian rhythm. '.repeat(20),
      '## Evening Wind-Down',
      'Dimming bright screens 45 minutes before bed helps melatonin onset. '.repeat(18),
    ].join('\n\n');

    const first = service.chunkDocument(doc);
    const second = service.chunkDocument(doc);

    expect(first).toEqual(second);
    expect(first.map((chunk) => chunk.chunkIndex)).toEqual(
      first.map((_, idx) => idx),
    );
  });

  it('preserves heading context across multiple sections and chunks', () => {
    const doc = [
      '# Hydration Habits',
      'Drink water steadily throughout the morning and afternoon.',
      '## Electrolyte Balance',
      'Include mineral-rich whole foods such as leafy greens, lentils, and seeds. '.repeat(15),
    ].join('\n\n');

    const chunks = service.chunkDocument(doc);

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].heading).toBe('Hydration Habits');
    for (const chunk of chunks.slice(1)) {
      expect(chunk.heading).toBe('Electrolyte Balance');
    }
  });

  it('chunks long documents without headings within configured max character bounds', () => {
    const sentences = Array.from(
      { length: 28 },
      (_, i) =>
        `Sentence ${i + 1} explains steady daily wellness habits and consistent hydration.`,
    ).join(' ');

    const chunks = service.chunkDocument(sentences);

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.heading).toBeNull();
      expect(chunk.content.length).toBeLessThanOrEqual(CHUNKING_CONFIG.MAX_CHARS);
      expect(chunk.content.trim().length).toBeGreaterThan(0);
    }
  });

  it('includes word-safe overlap between consecutive chunks in the same section', () => {
    const sentences = Array.from(
      { length: 20 },
      (_, i) =>
        `Habit item number ${i + 1} encourages gentle scalp massage during lukewarm washes.`,
    ).join(' ');

    const chunks = service.chunkDocument(sentences);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    const firstTailWords = chunks[0].content.split(/\s+/).slice(-4).join(' ');
    const overlapOffset = chunks[1].content.indexOf(firstTailWords);
    expect(overlapOffset).toBeGreaterThanOrEqual(0);
    expect(overlapOffset).toBeLessThan(CHUNKING_CONFIG.OVERLAP_CHARS);
  });
});
