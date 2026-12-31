import { createHash } from 'crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { CarePlanActivityCategory, Prisma } from '@prisma/client';
import { WELLNESS_DISCLAIMER } from '../assistant/assistant.service';
import {
  CareContextBuilder,
  type CareContext,
} from '../assistant/context/care-context.builder';
import {
  KnowledgeRetrievalService,
  type RetrievedKnowledgeChunk,
} from '../assistant/knowledge/knowledge-retrieval.service';
import { LLM_PROVIDER } from '../assistant/providers/assistant.tokens';
import type { LlmProvider } from '../assistant/providers/llm-provider.interface';
import { verifyAndSanitizeCitations } from '../assistant/safety/citation-verifier';
import { validateAssistantOutput } from '../assistant/safety/output-validator';
import { detectRedFlag } from '../assistant/safety/red-flag.detector';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRecommendationsDto } from './dto/create-recommendations.dto';

export interface RecommendationCitation {
  documentId: string;
  chunkId: string;
  title: string;
  source: string;
  topic: string;
  excerpt: string;
}

export interface GeneratedRecommendationItem {
  title: string;
  category: CarePlanActivityCategory;
  description: string;
  reason: string;
  suggestedDuration: string;
  citations: RecommendationCitation[];
}

const RECOMMENDATION_LLM_DEADLINE_MS = 12_000;

function hashRecommendation(
  userId: string,
  category: CarePlanActivityCategory,
  title: string,
): string {
  return createHash('sha256')
    .update(`${userId}:${category}:${title.trim().toLowerCase()}`)
    .digest('hex');
}

function buildCitations(
  chunks: RetrievedKnowledgeChunk[],
): RecommendationCitation[] {
  const seen = new Set<string>();
  const citations: RecommendationCitation[] = [];
  for (const chunk of chunks) {
    if (seen.has(chunk.documentId)) continue;
    seen.add(chunk.documentId);
    citations.push({
      documentId: chunk.documentId,
      chunkId: chunk.chunkId,
      title: chunk.title,
      source: chunk.source,
      topic: chunk.topic,
      excerpt: chunk.excerpt,
    });
  }
  return citations;
}

function matchCitationsForCategory(
  category: CarePlanActivityCategory,
  allCitations: RecommendationCitation[],
): RecommendationCitation[] {
  const topicKeywords: Record<CarePlanActivityCategory, string[]> = {
    FITNESS: ['fitness', 'exercise', 'movement', 'routine'],
    HABITS: ['habit', 'scalp', 'hygiene', 'routine', 'dandruff'],
    NUTRITION: ['nutrition', 'diet', 'iron', 'protein', 'hydration'],
    SLEEP: ['sleep', 'recovery', 'rest'],
    STRESS: ['stress', 'calm', 'breathing'],
    CONSISTENCY: ['consistency', 'routine', 'habit', 'adherence'],
    HYDRATION: ['hydration', 'water', 'fluid', 'nutrition'],
    MINDFULNESS: ['mindfulness', 'stress', 'calm', 'breathing'],
    GENERAL_WELLNESS: ['wellness', 'habit', 'routine', 'lifestyle'],
  };
  const keys = topicKeywords[category] ?? [];
  const matched = allCitations.filter((c) =>
    keys.some(
      (k) =>
        c.topic.toLowerCase().includes(k) || c.title.toLowerCase().includes(k),
    ),
  );
  return matched.length > 0 ? matched.slice(0, 2) : allCitations.slice(0, 1);
}

@Injectable()
export class CarePlanRecommendationsService {
  private readonly logger = new Logger(CarePlanRecommendationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly careContextBuilder: CareContextBuilder,
    private readonly knowledgeRetrievalService: KnowledgeRetrievalService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  private buildDeterministicRecommendations(
    context: CareContext | null,
    dto: CreateRecommendationsDto,
    allCitations: RecommendationCitation[],
  ): GeneratedRecommendationItem[] {
    const items: GeneratedRecommendationItem[] = [];
    const rootCauses = (context?.assessment?.rootCauses ?? []).map((r) =>
      r.toLowerCase(),
    );
    const adherence = context?.weeklyProgress?.adherenceRate ?? 0;
    const preferred = new Set(dto.preferredCategories ?? []);
    const goalsText = (dto.goals ?? []).join(', ');

    const addItem = (
      category: CarePlanActivityCategory,
      title: string,
      description: string,
      reason: string,
      suggestedDuration: string,
    ) => {
      if (
        items.some(
          (i) => i.title.toLowerCase() === title.toLowerCase(),
        )
      ) {
        return;
      }
      const citations = matchCitationsForCategory(category, allCitations);
      items.push({
        title,
        category,
        description,
        reason,
        suggestedDuration,
        citations,
      });
    };

    if (
      rootCauses.some((r) => r.includes('sleep')) ||
      preferred.has(CarePlanActivityCategory.SLEEP)
    ) {
      addItem(
        CarePlanActivityCategory.SLEEP,
        'Consistent Sleep & Wind-Down Window',
        'Aim for a regular bedtime and dim bright screens 30 minutes before sleep to support overnight recovery.',
        context?.assessment
          ? `Recommended based on your latest assessment (${context.assessment.severity} severity) highlighting sleep focus.`
          : 'Recommended to support your sleep recovery goal.',
        '30 min/evening',
      );
    }

    if (
      rootCauses.some((r) => r.includes('stress')) ||
      preferred.has(CarePlanActivityCategory.STRESS)
    ) {
      addItem(
        CarePlanActivityCategory.STRESS,
        'Daily Guided Breathing Reset',
        'Practice 10 minutes of slow paced breathing or quiet mindfulness to help manage daily stress.',
        context?.assessment
          ? 'Aligned with stress-management focus areas in your assessment.'
          : 'Aligned with your stress-management preference.',
        '10 min/day',
      );
    }

    if (
      rootCauses.some((r) => r.includes('nutrition') || r.includes('diet')) ||
      preferred.has(CarePlanActivityCategory.NUTRITION)
    ) {
      addItem(
        CarePlanActivityCategory.NUTRITION,
        'Balanced Protein & Hydration Education',
        'Learn how balanced meals with protein, iron-rich foods, and regular hydration support everyday wellness.',
        'Supports general nutrition education without restrictive diets.',
        '15 min/day',
      );
    }

    if (preferred.has(CarePlanActivityCategory.FITNESS) || items.length < 3) {
      addItem(
        CarePlanActivityCategory.FITNESS,
        'Moderate Daily Movement Habit',
        'Include light-to-moderate movement such as a brisk walk or gentle mobility session.',
        goalsText
          ? `Supports your goal (${goalsText}) with approachable daily movement.`
          : 'Supports general fitness and daily energy.',
        '20 min/day',
      );
    }

    if (
      preferred.has(CarePlanActivityCategory.CONSISTENCY) ||
      adherence < 70 ||
      items.length < 4
    ) {
      addItem(
        CarePlanActivityCategory.CONSISTENCY,
        'Two-Minute Habit Stacking',
        'Attach a small wellness habit to an existing daily anchor (such as after morning tea or brushing) to build consistency.',
        context?.weeklyProgress && context.weeklyProgress.totalTasks > 0
          ? `Your recent 7-day routine adherence is ${adherence}%; habit stacking helps make routines easier to sustain.`
          : 'Helps build repeatable daily consistency from day one.',
        '5–10 min/day',
      );
    }

    if (preferred.has(CarePlanActivityCategory.HABITS) || items.length < 4) {
      addItem(
        CarePlanActivityCategory.HABITS,
        'Gentle Daily Wellness Check-In',
        'Keep a brief evening note on hydration, scalp comfort, and energy to spot helpful patterns over time.',
        dto.feedback
          ? 'Tailored to your feedback on routine preferences.'
          : 'Encourages mindful, sustainable healthy habits.',
        '5 min/day',
      );
    }

    return items.slice(0, 6);
  }

  private async tryAiSummaryRefinement(
    items: GeneratedRecommendationItem[],
    context: CareContext | null,
  ): Promise<GeneratedRecommendationItem[]> {
    if (items.length === 0) return items;

    const systemPrompt =
      'You are a wellness educator refining short educational habit descriptions. ' +
      'Never diagnose, prescribe, recommend dosages, or guarantee medical results. ' +
      'Return ONLY a JSON array of objects [{"title": string, "description": string}].';
    const userPrompt = JSON.stringify({
      hasAssessment: Boolean(context?.assessment),
      items: items.map((i) => ({ title: i.title, description: i.description })),
    });

    try {
      const output = await this.llm.generateText({
        systemPrompt,
        userPrompt,
        maxTokens: 450,
        deadlineMs: RECOMMENDATION_LLM_DEADLINE_MS,
      });

      const raw = output.text?.trim() ?? '';
      const firstBracket = raw.indexOf('[');
      const lastBracket = raw.lastIndexOf(']');
      if (firstBracket === -1 || lastBracket <= firstBracket) {
        return items;
      }

      const parsed = JSON.parse(raw.slice(firstBracket, lastBracket + 1));
      if (!Array.isArray(parsed)) {
        return items;
      }

      const refinedByTitle = new Map<string, string>();
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as { title?: unknown; description?: unknown };
        if (
          typeof rec.title === 'string' &&
          typeof rec.description === 'string' &&
          rec.description.trim().length > 0
        ) {
          const safety = validateAssistantOutput(rec.description);
          if (safety.safe) {
            refinedByTitle.set(
              rec.title.trim().toLowerCase(),
              rec.description.trim().slice(0, 500),
            );
          }
        }
      }

      return items.map((item) => {
        const refined = refinedByTitle.get(item.title.toLowerCase());
        if (!refined) return item;
        const citationCheck = verifyAndSanitizeCitations({
          answer: refined,
          retrievedSources: item.citations,
        });
        return citationCheck.usedFallback
          ? item
          : { ...item, description: citationCheck.answer };
      });
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'recommendations_ai_refinement_fallback',
        }),
      );
      return items;
    }
  }

  async generateRecommendations(userId: string, dto: CreateRecommendationsDto) {
    const combinedInput = [
      ...(dto.goals ?? []),
      dto.feedback ?? '',
    ]
      .join(' ')
      .trim();

    if (combinedInput) {
      const redFlag = detectRedFlag(combinedInput);
      if (redFlag.triggered) {
        throw new BadRequestException(redFlag.safeMessage);
      }
    }

    const context = await this.careContextBuilder
      .build(userId)
      .catch(() => null);

    const queryParts = [
      ...(dto.goals ?? []),
      ...(dto.preferredCategories ?? []),
      ...(context?.assessment?.rootCauses ?? []),
      'sleep stress nutrition routine consistency',
    ];
    const retrieval = await this.knowledgeRetrievalService
      .retrieve(queryParts.join(' '))
      .catch(() => ({
        results: [] as RetrievedKnowledgeChunk[],
        skipped: false,
        effectiveQuery: '',
      }));

    const allCitations = buildCitations(retrieval.results);
    const baseItems = this.buildDeterministicRecommendations(
      context,
      dto,
      allCitations,
    );
    const finalItems = await this.tryAiSummaryRefinement(baseItems, context);

    // Filter out any item that fails output safety validation.
    const safeItems = finalItems.filter(
      (item) =>
        validateAssistantOutput(`${item.title} ${item.description} ${item.reason}`)
          .safe,
    );

    const persisted = await Promise.all(
      safeItems.map((item) => {
        const contentHash = hashRecommendation(
          userId,
          item.category,
          item.title,
        );
        return this.prisma.carePlanRecommendation.upsert({
          where: {
            userId_contentHash: { userId, contentHash },
          },
          update: {
            description: item.description,
            reason: item.reason,
            suggestedDuration: item.suggestedDuration,
            citations: item.citations as unknown as Prisma.InputJsonValue,
          },
          create: {
            userId,
            title: item.title,
            category: item.category,
            description: item.description,
            reason: item.reason,
            suggestedDuration: item.suggestedDuration,
            citations: item.citations as unknown as Prisma.InputJsonValue,
            contentHash,
          },
        });
      }),
    );

    return {
      recommendations: persisted,
      disclaimer: WELLNESS_DISCLAIMER,
    };
  }

  async listRecommendations(userId: string) {
    const recommendations = await this.prisma.carePlanRecommendation.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return {
      recommendations,
      disclaimer: WELLNESS_DISCLAIMER,
    };
  }
}
