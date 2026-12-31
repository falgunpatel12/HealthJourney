import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnalyticsService } from '../analytics/analytics.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import type { AssessmentScoreResult } from '../assessments/assessment-scoring';
import {
  CareContextBuilder,
  type CareContext,
} from './context/care-context.builder';
import { buildConversationPrompt } from './context/care-prompt.builder';
import {
  KnowledgeRetrievalService,
  type RetrievedKnowledgeChunk,
} from './knowledge/knowledge-retrieval.service';
import { EMBEDDING_PROVIDER, LLM_PROVIDER } from './providers/assistant.tokens';
import type { EmbeddingProvider } from './providers/embedding-provider.interface';
import type { LlmProvider } from './providers/llm-provider.interface';
import { verifyAndSanitizeCitations } from './safety/citation-verifier';
import { validateAssistantOutput } from './safety/output-validator';
import { detectRedFlag } from './safety/red-flag.detector';

export const WELLNESS_DISCLAIMER =
  'General wellness information only — not medical advice, diagnosis, or treatment. Consult a qualified healthcare professional for medical concerns.';

const LEGACY_LLM_DEADLINE_MS = 20_000;

export type AssistantOutcome =
  | 'ANSWERED'
  | 'RED_FLAG'
  | 'NO_RELEVANT_SOURCES'
  | 'PROVIDER_FALLBACK';

export interface AssistantAskResponse {
  answer: string;
  sources: { title: string; source: string }[];
  disclaimer: string;
  outcome: AssistantOutcome;
}

function deduplicateLegacySources(
  chunks: RetrievedKnowledgeChunk[],
): { title: string; source: string }[] {
  const seen = new Set<string>();
  const sources: { title: string; source: string }[] = [];
  for (const chunk of chunks) {
    if (seen.has(chunk.documentId)) {
      continue;
    }
    seen.add(chunk.documentId);
    sources.push({ title: chunk.title, source: chunk.source });
  }
  return sources;
}

function buildFallbackScoreExplanation(result: AssessmentScoreResult): string {
  const drivers =
    result.rootCauses.length > 0
      ? result.rootCauses.join(', ')
      : 'general preventive habits';
  return (
    `Your lifestyle assessment shows a ${result.severity.toLowerCase()} risk score of ` +
    `${result.score}/100. The main focus areas highlighted by your answers are ${drivers}. ` +
    `Your suggested starting program is "${result.recommendedPlan.title}" ` +
    `(${result.recommendedPlan.durationDays} days), designed to support steady daily habits. ` +
    `This summary is for general wellness guidance only, not medical advice.`
  );
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly routinesService: RoutinesService,
    private readonly analyticsService: AnalyticsService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
    @Optional()
    private readonly knowledgeRetrievalService?: KnowledgeRetrievalService,
    @Optional()
    private readonly careContextBuilder?: CareContextBuilder,
  ) {}

  private isEnabled(): boolean {
    return (
      String(this.config.get<string>('ASSISTANT_ENABLED') ?? 'false')
        .trim()
        .toLowerCase() === 'true'
    );
  }

  /**
   * Generate a short (< 120 words) friendly explanation of a deterministic assessment score.
   * Never sends name, email, or userId to the LLM. Falls back to a deterministic template on failure.
   */
  async explainAssessmentScore(result: AssessmentScoreResult): Promise<string> {
    if (!this.isEnabled()) {
      return buildFallbackScoreExplanation(result);
    }

    const systemPrompt =
      'You are a supportive wellness assistant explaining a pre-calculated lifestyle assessment result. ' +
      'Explain only the provided score, severity, focus areas, and recommended plan in under 120 words. ' +
      'Do not change the score or plan, do not diagnose medical conditions, and do not recommend medications or dosages. ' +
      'Use warm, plain language and note that this is general wellness guidance, not medical advice.';

    const userPrompt = [
      `Score: ${result.score}/100`,
      `Severity: ${result.severity}`,
      `Focus areas: ${result.rootCauses.join(', ') || 'Preventive maintenance'}`,
      `Recommended plan: ${result.recommendedPlan.title} (${result.recommendedPlan.durationDays} days)`,
      `Rationale: ${result.recommendedPlan.rationale}`,
    ].join('\n');

    try {
      const output = await this.llm.generateText({
        systemPrompt,
        userPrompt,
        maxTokens: 220,
        deadlineMs: LEGACY_LLM_DEADLINE_MS,
      });
      const candidate = output.text?.trim() ?? '';
      if (!candidate || !validateAssistantOutput(candidate).safe) {
        return buildFallbackScoreExplanation(result);
      }
      return candidate;
    } catch {
      this.logger.warn(
        'Score explanation LLM call failed; falling back to deterministic template.',
      );
      return buildFallbackScoreExplanation(result);
    }
  }

  private async buildSafeContext(userId: string): Promise<CareContext> {
    if (this.careContextBuilder) {
      return this.careContextBuilder.build(userId);
    }

    const [activePlan, todayTasks, weeklyAdherence] = await Promise.all([
      this.prisma.carePlan.findFirst({
        where: { userId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        select: { title: true, durationDays: true },
      }),
      this.routinesService.findAll(userId),
      this.analyticsService.getWeeklyAdherence(userId),
    ]);

    return {
      assessment: null,
      carePlan: activePlan
        ? {
            id: 'legacy-plan',
            title: activePlan.title,
            description: '',
            status: 'ACTIVE',
            durationDays: activePlan.durationDays,
            startDate: new Date().toISOString(),
            startDateKey: new Date().toISOString().slice(0, 10),
            endDate: new Date().toISOString(),
            endDateKey: new Date().toISOString().slice(0, 10),
            brand: { name: 'HealthJourney', slug: 'healthjourney' },
            progress: {
              currentDay: 1,
              durationDays: activePlan.durationDays,
              daysRemaining: Math.max(0, activePlan.durationDays - 1),
              percentComplete: 0,
              hasStarted: true,
            },
          }
        : null,
      todayRoutines: todayTasks.map((t, idx) => ({
        id: `legacy-task-${idx}`,
        carePlanId: 'legacy-plan',
        title: t.title,
        description: '',
        timeOfDay: 'MORNING',
        recurrence: 'DAILY',
        dayNumber: 1,
        isCompleted: false,
      })),
      weeklyProgress: {
        period: 'LAST_7_DAYS',
        startDate: '',
        endDate: '',
        totalTasks: weeklyAdherence.totalTasks,
        completedTasks: weeklyAdherence.completedTasks,
        pendingTasks: Math.max(
          0,
          weeklyAdherence.totalTasks - weeklyAdherence.completedTasks,
        ),
        adherenceRate: weeklyAdherence.adherenceRate,
        activeDays: 0,
        trend: 'NO_DATA',
        today: {
          date: '',
          totalTasks: todayTasks.length,
          completedTasks: 0,
          pendingTasks: todayTasks.length,
          adherenceRate: 0,
        },
        yesterday: {
          date: '',
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        },
        dailyProgress: [],
      },
      generatedAt: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
    };
  }

  /**
   * Answer a customer's general wellness question using database-backed knowledge retrieval,
   * non-PII user context, and the shared Care Coach safety/citation pipeline.
   */
  async ask(userId: string, rawQuestion: string): Promise<AssistantAskResponse> {
    const question = rawQuestion.trim().replace(/\s+/g, ' ');

    // 1. Deterministic red-flag gate BEFORE any embedding, retrieval, or LLM call.
    const redFlag = detectRedFlag(question);
    if (redFlag.triggered) {
      this.logger.log(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'RED_FLAG',
          reason: redFlag.reason,
          sourceIds: [],
        }),
      );
      return {
        answer: redFlag.safeMessage!,
        sources: [],
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'RED_FLAG',
      };
    }

    // 2. Retrieve approved knowledge chunks via KnowledgeRetrievalService (no static fallback).
    if (!this.knowledgeRetrievalService) {
      this.logger.warn(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'PROVIDER_FALLBACK',
          reason: 'retrieval_unavailable',
          sourceIds: [],
        }),
      );
      return {
        answer:
          'I am having trouble searching the wellness library right now. Please try again in a moment, or consult a healthcare professional for urgent questions.',
        sources: [],
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'PROVIDER_FALLBACK',
      };
    }

    let matches: RetrievedKnowledgeChunk[] = [];
    try {
      const retrieval = await this.knowledgeRetrievalService.retrieve(question);
      matches = retrieval.results;
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'PROVIDER_FALLBACK',
          reason: 'retrieval_failed',
          sourceIds: [],
        }),
      );
      return {
        answer:
          'I am having trouble searching the wellness library right now. Please try again in a moment, or consult a healthcare professional for urgent questions.',
        sources: [],
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'PROVIDER_FALLBACK',
      };
    }

    if (matches.length === 0) {
      this.logger.log(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'NO_RELEVANT_SOURCES',
          sourceIds: [],
        }),
      );
      return {
        answer:
          'I do not have enough approved wellness information to answer that question safely. Please ask about sleep, stress, nutrition, scalp care, or routine consistency — or consult a qualified healthcare professional.',
        sources: [],
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'NO_RELEVANT_SOURCES',
      };
    }

    const sources = deduplicateLegacySources(matches);

    // 3. Minimal non-PII user context (never name, email, or userId).
    let context: CareContext | null = null;
    try {
      context = await this.buildSafeContext(userId);
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'assistant_context_fetch_failed',
        }),
      );
    }

    // When ASSISTANT_ENABLED is false, return a grounded summary directly from retrieved chunks without external API calls.
    if (!this.isEnabled()) {
      const top = matches[0];
      const planLine =
        context?.carePlan && context.weeklyProgress
          ? ` Your active plan "${context.carePlan.title}" currently has ${context.todayRoutines.length} task(s) scheduled today and ${context.weeklyProgress.adherenceRate}% adherence over the last 7 days.`
          : '';

      this.logger.log(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'ANSWERED',
          mode: 'local_grounded',
          sourceIds: matches.map((m) => m.slug),
        }),
      );

      return {
        answer: `${top.content}${planLine} (Source: ${top.source})`,
        sources,
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'ANSWERED',
      };
    }

    // 4. Call LLM with shared CARE_COACH_SYSTEM_PROMPT, XML escaping, and context precedence.
    const effectiveContext: CareContext = context ?? {
      assessment: null,
      carePlan: null,
      todayRoutines: [],
      weeklyProgress: {
        period: 'LAST_7_DAYS',
        startDate: '',
        endDate: '',
        totalTasks: 0,
        completedTasks: 0,
        pendingTasks: 0,
        adherenceRate: 0,
        activeDays: 0,
        trend: 'NO_DATA',
        today: {
          date: '',
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        },
        yesterday: {
          date: '',
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        },
        dailyProgress: [],
      },
      generatedAt: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
    };

    const prompt = buildConversationPrompt({
      context: effectiveContext,
      matches,
      history: [],
      userMessage: question,
    });

    try {
      const output = await this.llm.generateText({
        systemPrompt: prompt.systemPrompt,
        userPrompt: prompt.userPrompt,
        messages: prompt.messages,
        maxTokens: 350,
        deadlineMs: LEGACY_LLM_DEADLINE_MS,
      });

      const trimmedAnswer = output.text?.trim() ?? '';
      if (!trimmedAnswer) {
        this.logger.warn(
          JSON.stringify({
            event: 'assistant_ask',
            outcome: 'PROVIDER_FALLBACK',
            reason: 'empty_response',
            sourceIds: matches.map((m) => m.slug),
          }),
        );

        return {
          answer:
            'I could not reach the AI assistant right now. Based on our approved wellness library: ' +
            matches[0].content,
          sources,
          disclaimer: WELLNESS_DISCLAIMER,
          outcome: 'PROVIDER_FALLBACK',
        };
      }

      const outputSafety = validateAssistantOutput(trimmedAnswer);
      if (!outputSafety.safe) {
        this.logger.warn(
          JSON.stringify({
            event: 'assistant_ask_output_blocked',
            outcome: 'RED_FLAG',
            safetyCode: outputSafety.reason,
          }),
        );

        return {
          answer: outputSafety.safeFallbackMessage!,
          sources: [],
          disclaimer: WELLNESS_DISCLAIMER,
          outcome: 'RED_FLAG',
        };
      }

      const citationCheck = verifyAndSanitizeCitations({
        answer: trimmedAnswer,
        retrievedSources: sources,
      });

      if (citationCheck.usedFallback) {
        this.logger.warn(
          JSON.stringify({
            event: 'assistant_ask_output_blocked',
            outcome: 'RED_FLAG',
            safetyCode: 'citation_fallback',
          }),
        );

        return {
          answer: citationCheck.answer,
          sources: [],
          disclaimer: WELLNESS_DISCLAIMER,
          outcome: 'RED_FLAG',
        };
      }

      this.logger.log(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'ANSWERED',
          sourceIds: matches.map((m) => m.slug),
        }),
      );

      return {
        answer: citationCheck.answer,
        sources: citationCheck.verifiedSources,
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'ANSWERED',
      };
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'assistant_ask',
          outcome: 'PROVIDER_FALLBACK',
          sourceIds: matches.map((m) => m.slug),
        }),
      );

      return {
        answer:
          'I could not reach the AI assistant right now. Based on our approved wellness library: ' +
          matches[0].content,
        sources,
        disclaimer: WELLNESS_DISCLAIMER,
        outcome: 'PROVIDER_FALLBACK',
      };
    }
  }
}
