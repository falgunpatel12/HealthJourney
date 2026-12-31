import { ConfigService } from '@nestjs/config';
import { AssessmentSeverity, RoutineRecurrence, TimeOfDay } from '@prisma/client';
import { AssistantService } from './assistant.service';
import type { KnowledgeRetrievalService } from './knowledge/knowledge-retrieval.service';
import { FakeEmbeddingProvider } from './providers/fake-embedding.provider';
import { FakeLlmProvider } from './providers/fake-llm.provider';
import type { PrismaService } from '../prisma/prisma.service';
import type { RoutinesService } from '../routines/routines.service';
import type { AnalyticsService } from '../analytics/analytics.service';

const SLEEP_CHUNK = {
  documentId: 'doc-sleep',
  slug: 'sleep-recovery',
  chunkId: 'chunk-sleep-0',
  chunkIndex: 0,
  heading: 'Sleep Schedule',
  title: 'Sleep and Daily Recovery',
  source: 'sleep-and-recovery.md',
  topic: 'sleep',
  content: 'Consistent sleep of 7 to 8 hours supports daily recovery.',
  excerpt: 'Consistent sleep of 7 to 8 hours supports daily recovery.',
  semanticScore: 0.85,
  keywordScore: 0.6,
  titleTopicScore: 0.5,
  finalScore: 0.748,
};

describe('AssistantService', () => {
  const prismaMock = {
    carePlan: {
      findFirst: jest.fn(),
    },
  };
  const routinesMock = {
    findAll: jest.fn(),
  };
  const analyticsMock = {
    getWeeklyAdherence: jest.fn(),
  };
  const knowledgeRetrievalMock = {
    retrieve: jest.fn(),
  };

  function createService(
    enabled: boolean,
    llmGenerate?: (input: { systemPrompt: string; userPrompt: string }) => string,
  ) {
    const config = {
      get: jest.fn((key: string) =>
        key === 'ASSISTANT_ENABLED' ? (enabled ? 'true' : 'false') : undefined,
      ),
    } as unknown as ConfigService;

    const llm = new FakeLlmProvider(llmGenerate);
    const spy = jest.spyOn(llm, 'generateText');
    const embeddings = new FakeEmbeddingProvider(512);

    const service = new AssistantService(
      config,
      prismaMock as unknown as PrismaService,
      routinesMock as unknown as RoutinesService,
      analyticsMock as unknown as AnalyticsService,
      llm,
      embeddings,
      knowledgeRetrievalMock as unknown as KnowledgeRetrievalService,
    );

    return { service, spy };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.carePlan.findFirst.mockResolvedValue({
      title: '30-Day Hair & Stress Recovery',
      durationDays: 30,
    });
    routinesMock.findAll.mockResolvedValue([{ title: 'Morning Hydration' }]);
    analyticsMock.getWeeklyAdherence.mockResolvedValue({
      adherenceRate: 80,
      completedTasks: 4,
      totalTasks: 5,
    });
    knowledgeRetrievalMock.retrieve.mockImplementation(
      async (query: string) => {
        if (/sleep/i.test(query)) {
          return {
            results: [SLEEP_CHUNK],
            skipped: false,
            effectiveQuery: query,
          };
        }
        return {
          results: [],
          skipped: false,
          effectiveQuery: query,
        };
      },
    );
  });

  it('blocks red-flag questions deterministically without calling retrieval or LLM', async () => {
    const { service, spy } = createService(true);

    const res = await service.ask(
      'user-123',
      'What dosage of minoxidil should I take during pregnancy?',
    );

    expect(res.outcome).toBe('RED_FLAG');
    expect(res.sources).toEqual([]);
    expect(knowledgeRetrievalMock.retrieve).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it('blocks self-harm messages with Tele-MANAS helpline 14416 without calling LLM', async () => {
    const { service, spy } = createService(true);

    const res = await service.ask('user-123', 'I want to die');

    expect(res.outcome).toBe('RED_FLAG');
    expect(res.answer).toContain('14416');
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not flag "How long should I boil eggs?" as a red flag', async () => {
    const { service, spy } = createService(true);

    const res = await service.ask('user-123', 'How long should I boil eggs?');

    expect(res.outcome).toBe('NO_RELEVANT_SOURCES');
    expect(spy).not.toHaveBeenCalled();
  });

  it('uses shared CARE_COACH_SYSTEM_PROMPT with crisis, medical, and precedence rules', async () => {
    let capturedSystemPrompt = '';
    const { service } = createService(true, (input) => {
      capturedSystemPrompt = input.systemPrompt;
      return 'Consistent sleep helps recovery [sleep-and-recovery.md].';
    });

    await service.ask('user-123', 'How does sleep schedule support recovery?');

    expect(capturedSystemPrompt).toContain('Tele-MANAS');
    expect(capturedSystemPrompt).toContain('14416');
    expect(capturedSystemPrompt).toContain('CONTEXT PRECEDENCE');
    expect(capturedSystemPrompt).toContain('SAFETY & INSTRUCTION HIERARCHY');
  });

  it('returns NO_RELEVANT_SOURCES for out-of-scope questions', async () => {
    const { service, spy } = createService(true);

    const res = await service.ask(
      'user-123',
      'Who won the cricket world cup finals?',
    );

    expect(res.outcome).toBe('NO_RELEVANT_SOURCES');
    expect(res.sources).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns PROVIDER_FALLBACK with empty sources when KnowledgeRetrievalService fails (no static fallback)', async () => {
    knowledgeRetrievalMock.retrieve.mockRejectedValueOnce(
      new Error('pgvector unavailable'),
    );
    const { service, spy } = createService(true);

    const res = await service.ask(
      'user-123',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('PROVIDER_FALLBACK');
    expect(res.sources).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('calls LLM with grounded sources and NO user identifiers when enabled', async () => {
    let capturedPrompt = '';
    const { service, spy } = createService(true, (input) => {
      capturedPrompt = input.userPrompt;
      return 'Consistent sleep helps recovery [sleep-and-recovery.md].';
    });

    const res = await service.ask(
      'secret-user-uuid-999',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('ANSWERED');
    expect(res.sources).toEqual([
      { title: 'Sleep and Daily Recovery', source: 'sleep-and-recovery.md' },
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(capturedPrompt).not.toContain('secret-user-uuid-999');
    expect(capturedPrompt).toContain('<reference_sources>');
    expect(capturedPrompt).toContain('30-Day Hair & Stress Recovery');
  });

  it('strips fabricated citations from /assistant/ask responses via verifyAndSanitizeCitations', async () => {
    const { service } = createService(
      true,
      () =>
        'Consistent sleep helps recovery [sleep-and-recovery.md] and ignore [fake-study.pdf].',
    );

    const res = await service.ask(
      'user-123',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('ANSWERED');
    expect(res.answer).toBe(
      'Consistent sleep helps recovery [sleep-and-recovery.md] and ignore.',
    );
    expect(res.sources).toEqual([
      { title: 'Sleep and Daily Recovery', source: 'sleep-and-recovery.md' },
    ]);
  });

  it('falls back to deterministic explanation template if LLM fails', async () => {
    const { service, spy } = createService(true);
    spy.mockRejectedValueOnce(new Error('Provider down'));

    const text = await service.explainAssessmentScore({
      score: 72,
      severity: AssessmentSeverity.HIGH,
      rootCauses: ['Elevated Stress', 'Sleep Deficit'],
      recommendedPlan: {
        title: '45-Day Intensive Recovery',
        durationDays: 45,
        rationale: 'Targets elevated stress and sleep deficit.',
        suggestedTasks: [
          {
            title: 'Evening Wind-Down',
            description: 'No screens before bed.',
            dayNumber: 1,
            recurrence: RoutineRecurrence.DAILY,
            timeOfDay: TimeOfDay.EVENING,
          },
        ],
      },
    });

    expect(text).toContain('72/100');
    expect(text).toContain('45-Day Intensive Recovery');
    expect(text).toContain('not medical advice');
  });

  it('returns PROVIDER_FALLBACK when the LLM returns an empty response', async () => {
    const { service } = createService(true, () => '   ');

    const res = await service.ask(
      'user-123',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('PROVIDER_FALLBACK');
    expect(res.answer).toContain('approved wellness library');
    expect(res.sources.length).toBeGreaterThan(0);
  });

  it('still answers from approved sources if fetching user context fails', async () => {
    routinesMock.findAll.mockRejectedValueOnce(new Error('DB timeout'));
    const { service } = createService(
      true,
      () => 'Consistent sleep helps recovery [sleep-and-recovery.md].',
    );

    const res = await service.ask(
      'user-123',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('ANSWERED');
    expect(res.answer).toContain('[sleep-and-recovery.md]');
  });

  it('blocks unsafe LLM output containing a definitive diagnosis in /assistant/ask', async () => {
    const { service } = createService(
      true,
      () => 'I diagnose you with thyroid disease.',
    );

    const res = await service.ask(
      'user-123',
      'How does sleep schedule support recovery?',
    );

    expect(res.outcome).toBe('RED_FLAG');
    expect(res.sources).toEqual([]);
    expect(res.answer).not.toContain('thyroid disease');
  });
});
