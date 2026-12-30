import { ConfigService } from '@nestjs/config';
import { AssessmentSeverity, RoutineRecurrence, TimeOfDay } from '@prisma/client';
import { AssistantService } from './assistant.service';
import { FakeEmbeddingProvider } from './providers/fake-embedding.provider';
import { FakeLlmProvider } from './providers/fake-llm.provider';
import type { PrismaService } from '../prisma/prisma.service';
import type { RoutinesService } from '../routines/routines.service';
import type { AnalyticsService } from '../analytics/analytics.service';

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
  });

  it('blocks red-flag questions deterministically without calling the LLM', async () => {
    const { service, spy } = createService(true);

    const res = await service.ask(
      'user-123',
      'What dosage of minoxidil should I take during pregnancy?',
    );

    expect(res.outcome).toBe('RED_FLAG');
    expect(res.sources).toEqual([]);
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

  it('includes crisis and medical safety instructions in the LLM system prompt', async () => {
    let capturedSystemPrompt = '';
    const { service } = createService(true, (input) => {
      capturedSystemPrompt = input.systemPrompt;
      return 'Consistent sleep helps recovery [sleep-and-recovery.md].';
    });

    await service.ask('user-123', 'How does sleep schedule support recovery?');

    expect(capturedSystemPrompt).toContain('Tele-MANAS');
    expect(capturedSystemPrompt).toContain('14416');
    expect(capturedSystemPrompt).toContain('medications');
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
    expect(res.sources.length).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(capturedPrompt).not.toContain('secret-user-uuid-999');
    expect(capturedPrompt).toContain('<reference_sources>');
    expect(capturedPrompt).toContain('30-Day Hair & Stress Recovery');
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
