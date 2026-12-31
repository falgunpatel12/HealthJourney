import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanAdjustmentStatus,
  CarePlanFeedbackType,
  Prisma,
} from '@prisma/client';
import { WELLNESS_DISCLAIMER } from '../assistant/assistant.service';
import {
  KnowledgeRetrievalService,
  type RetrievedKnowledgeChunk,
} from '../assistant/knowledge/knowledge-retrieval.service';
import { verifyAndSanitizeCitations } from '../assistant/safety/citation-verifier';
import { validateAssistantOutput } from '../assistant/safety/output-validator';
import { detectRedFlag } from '../assistant/safety/red-flag.detector';
import { PrismaService } from '../prisma/prisma.service';
import type { DecideAdjustmentDto } from './dto/decide-adjustment.dto';
import type { SubmitActivityFeedbackDto } from './dto/submit-activity-feedback.dto';

export interface ProposedAdjustmentAction {
  type:
    | 'REDUCE_DURATION'
    | 'INCREASE_DURATION'
    | 'SHIFT_SCHEDULE_TIME'
    | 'REFINE_CATEGORY_FOCUS';
  targetCategory?: CarePlanActivityCategory;
  targetActivityIds?: string[];
  suggestedDuration?: number;
  suggestedTime?: string;
  suggestedCategory?: CarePlanActivityCategory;
}

interface CandidateAdjustment {
  triggerPattern: string;
  title: string;
  rationale: string;
  proposedAction: ProposedAdjustmentAction;
  retrievalQuery: string;
}

@Injectable()
export class CarePlanAdaptiveService {
  private readonly logger = new Logger(CarePlanAdaptiveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeRetrievalService: KnowledgeRetrievalService,
  ) {}

  private async verifyOwnedPlan(carePlanId: string, userId: string) {
    const plan = await this.prisma.carePlan.findFirst({
      where: { id: carePlanId, userId },
      select: { id: true, title: true, status: true, goal: true },
    });
    if (!plan) {
      throw new NotFoundException('Care plan not found');
    }
    return plan;
  }

  async submitActivityFeedback(
    activityId: string,
    userId: string,
    dto: SubmitActivityFeedbackDto,
  ) {
    const activity = await this.prisma.carePlanActivity.findUnique({
      where: { id: activityId },
      include: {
        carePlan: { select: { id: true, userId: true } },
      },
    });

    if (!activity || activity.carePlan.userId !== userId) {
      throw new NotFoundException('Care plan activity not found');
    }

    const noteText = dto.feedback?.trim() || null;
    const redFlag = noteText ? detectRedFlag(noteText) : { triggered: false };

    const updated = await this.prisma.carePlanActivity.update({
      where: { id: activityId },
      data: {
        feedbackType: dto.feedbackType,
        ...(dto.feedback !== undefined ? { feedback: noteText } : {}),
      },
    });

    return {
      activity: updated,
      safetyAlert: redFlag.triggered
        ? {
            triggered: true,
            triageLevel: redFlag.triageLevel ?? 'urgent',
            message: redFlag.safeMessage,
            disclaimer: WELLNESS_DISCLAIMER,
          }
        : { triggered: false },
    };
  }

  async listAdjustments(carePlanId: string, userId: string) {
    await this.verifyOwnedPlan(carePlanId, userId);
    return this.prisma.carePlanAdjustment.findMany({
      where: { carePlanId, userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async analyzeAndSuggestAdjustments(carePlanId: string, userId: string) {
    const plan = await this.verifyOwnedPlan(carePlanId, userId);

    const activities = await this.prisma.carePlanActivity.findMany({
      where: { carePlanId },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    });

    const feedbackNotes = activities
      .map((a) => a.feedback?.trim())
      .filter((n): n is string => Boolean(n))
      .join(' ');

    if (feedbackNotes) {
      const redFlag = detectRedFlag(feedbackNotes);
      if (redFlag.triggered) {
        return {
          carePlanId,
          generated: [],
          safetyAlert: {
            triggered: true,
            triageLevel: redFlag.triageLevel ?? 'urgent',
            message: redFlag.safeMessage,
            disclaimer: WELLNESS_DISCLAIMER,
          },
        };
      }
    }

    const candidates = this.detectAdjustmentCandidates(activities);
    if (candidates.length === 0) {
      return {
        carePlanId,
        generated: [],
        safetyAlert: { triggered: false },
      };
    }

    const existingPending = await this.prisma.carePlanAdjustment.findMany({
      where: {
        carePlanId,
        userId,
        status: CarePlanAdjustmentStatus.PENDING,
      },
      select: { triggerPattern: true },
    });
    const existingPatterns = new Set(
      existingPending.map((item) => item.triggerPattern),
    );

    let retrievedChunks: RetrievedKnowledgeChunk[] = [];
    try {
      const retrieval = await this.knowledgeRetrievalService.retrieve(
        `${plan.goal ?? plan.title} habit consistency wellness pacing`,
        { limit: 3 },
      );
      retrievedChunks = retrieval.results ?? [];
    } catch (err) {
      this.logger.warn(
        `Adaptive retrieval fallback for plan ${carePlanId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }

    const retrievedSources = retrievedChunks.map((chunk) => ({
      title: chunk.title,
      source: chunk.source,
      topic: chunk.topic,
      slug: chunk.slug,
    }));

    const created = [];
    for (const candidate of candidates) {
      if (existingPatterns.has(candidate.triggerPattern)) {
        continue;
      }

      const validated = validateAssistantOutput(candidate.rationale);

      const safeRationale = validated.safe
        ? candidate.rationale
        : 'Based on your recent activity feedback, a gentle schedule adjustment may help keep your routine sustainable. Please review and confirm if you would like to apply this change.';

      const citationCheck = verifyAndSanitizeCitations({
        answer: safeRationale,
        retrievedSources,
      });

      const record = await this.prisma.carePlanAdjustment.create({
        data: {
          carePlanId,
          userId,
          triggerPattern: candidate.triggerPattern,
          title: candidate.title,
          rationale: citationCheck.answer,
          proposedAction:
            candidate.proposedAction as unknown as Prisma.InputJsonValue,
          status: CarePlanAdjustmentStatus.PENDING,
          safetyNotice: WELLNESS_DISCLAIMER,
          citations:
            citationCheck.verifiedSources as unknown as Prisma.InputJsonValue,
        },
      });
      created.push(record);
    }

    return {
      carePlanId,
      generated: created,
      safetyAlert: { triggered: false },
    };
  }

  private detectAdjustmentCandidates(
    activities: Array<{
      id: string;
      category: CarePlanActivityCategory;
      status: CarePlanActivityStatus;
      estimatedDuration: number;
      scheduledTime: string | null;
      feedbackType: CarePlanFeedbackType | null;
    }>,
  ): CandidateAdjustment[] {
    const candidates: CandidateAdjustment[] = [];
    const pending = activities.filter(
      (a) => a.status === CarePlanActivityStatus.PENDING,
    );
    if (pending.length === 0) {
      return candidates;
    }

    // 1. TOO_DIFFICULT feedback -> shorten pending activities in same category
    const difficult = activities.filter(
      (a) => a.feedbackType === CarePlanFeedbackType.TOO_DIFFICULT,
    );
    if (difficult.length > 0) {
      const cat = difficult[0].category;
      const targets = pending.filter((p) => p.category === cat);
      const affected = targets.length > 0 ? targets : pending;
      const avgDur = Math.round(
        affected.reduce((sum, a) => sum + a.estimatedDuration, 0) /
          affected.length,
      );
      const suggestedDuration = Math.max(5, Math.round(avgDur * 0.7));

      candidates.push({
        triggerPattern: `TOO_DIFFICULT:${cat}`,
        title: `Ease ${cat.toLowerCase()} activity duration to ${suggestedDuration} min`,
        rationale: `You marked a recent ${cat.toLowerCase()} activity as too difficult. Shortening upcoming pending sessions to about ${suggestedDuration} minutes can help build steady consistency without overload.`,
        proposedAction: {
          type: 'REDUCE_DURATION',
          targetCategory: targets.length > 0 ? cat : undefined,
          targetActivityIds: affected.map((a) => a.id),
          suggestedDuration,
        },
        retrievalQuery: `${cat} gentle habit pacing`,
      });
    }

    // 2. Repeated skips (>= 2) in a category -> shift time & lighten
    const skipsByCategory = new Map<CarePlanActivityCategory, number>();
    for (const act of activities) {
      if (act.status === CarePlanActivityStatus.SKIPPED) {
        skipsByCategory.set(
          act.category,
          (skipsByCategory.get(act.category) ?? 0) + 1,
        );
      }
    }
    for (const [cat, skipCount] of skipsByCategory.entries()) {
      if (skipCount >= 2) {
        const targets = pending.filter((p) => p.category === cat);
        if (targets.length > 0) {
          const suggestedTime =
            targets[0].scheduledTime === 'EVENING' ? '08:30' : '19:00';
          candidates.push({
            triggerPattern: `REPEATED_SKIPS:${cat}`,
            title: `Reschedule ${cat.toLowerCase()} sessions to ${suggestedTime}`,
            rationale: `${skipCount} ${cat.toLowerCase()} activities were skipped recently. Moving upcoming pending sessions to ${suggestedTime} may better fit your daily rhythm.`,
            proposedAction: {
              type: 'SHIFT_SCHEDULE_TIME',
              targetCategory: cat,
              targetActivityIds: targets.map((a) => a.id),
              suggestedTime,
            },
            retrievalQuery: `${cat} routine adherence timing`,
          });
        }
      }
    }

    // 3. NOT_RELEVANT feedback -> refine category focus
    const notRelevant = activities.filter(
      (a) => a.feedbackType === CarePlanFeedbackType.NOT_RELEVANT,
    );
    if (notRelevant.length > 0) {
      const cat = notRelevant[0].category;
      const targets = pending.filter((p) => p.category === cat);
      if (targets.length > 0 && cat !== CarePlanActivityCategory.GENERAL_WELLNESS) {
        candidates.push({
          triggerPattern: `NOT_RELEVANT:${cat}`,
          title: `Refocus ${cat.toLowerCase()} tasks to general wellness habits`,
          rationale: `You noted that ${cat.toLowerCase()} activities felt less relevant. Updating pending tasks in this group to general wellness habits keeps your plan aligned with your goals.`,
          proposedAction: {
            type: 'REFINE_CATEGORY_FOCUS',
            targetCategory: cat,
            targetActivityIds: targets.map((a) => a.id),
            suggestedCategory: CarePlanActivityCategory.GENERAL_WELLNESS,
          },
          retrievalQuery: 'general wellness habit consistency',
        });
      }
    }

    // 4. TOO_EASY feedback -> gentle +5 min progression
    const tooEasy = activities.filter(
      (a) => a.feedbackType === CarePlanFeedbackType.TOO_EASY,
    );
    if (tooEasy.length > 0 && difficult.length === 0) {
      const cat = tooEasy[0].category;
      const targets = pending.filter((p) => p.category === cat);
      const affected = targets.length > 0 ? targets : pending;
      const avgDur = Math.round(
        affected.reduce((sum, a) => sum + a.estimatedDuration, 0) /
          affected.length,
      );
      const suggestedDuration = Math.min(45, avgDur + 5);

      if (suggestedDuration > avgDur) {
        candidates.push({
          triggerPattern: `TOO_EASY:${cat}`,
          title: `Gradually step up ${cat.toLowerCase()} duration to ${suggestedDuration} min`,
          rationale: `You found recent ${cat.toLowerCase()} sessions easy. A modest increase to ${suggestedDuration} minutes supports gradual progression while staying comfortable.`,
          proposedAction: {
            type: 'INCREASE_DURATION',
            targetCategory: targets.length > 0 ? cat : undefined,
            targetActivityIds: affected.map((a) => a.id),
            suggestedDuration,
          },
          retrievalQuery: `${cat} gradual progression`,
        });
      }
    }

    // 5. Low overall adherence fallback (<40% with >=3 decided)
    const decided = activities.filter(
      (a) => a.status !== CarePlanActivityStatus.PENDING,
    );
    const completed = decided.filter(
      (a) => a.status === CarePlanActivityStatus.COMPLETED,
    );
    if (
      decided.length >= 3 &&
      completed.length / decided.length < 0.4 &&
      candidates.length === 0
    ) {
      candidates.push({
        triggerPattern: 'LOW_OVERALL_ADHERENCE',
        title: 'Lighten upcoming daily activities to 10 minutes',
        rationale:
          'Recent completion has been under 40%. Temporarily capping upcoming pending sessions at 10 minutes can make daily follow-through easier.',
        proposedAction: {
          type: 'REDUCE_DURATION',
          targetActivityIds: pending.map((a) => a.id),
          suggestedDuration: 10,
        },
        retrievalQuery: 'sustainable habit adherence small steps',
      });
    }

    return candidates;
  }

  async acceptAdjustment(
    adjustmentId: string,
    userId: string,
    dto?: DecideAdjustmentDto,
  ) {
    const adjustment = await this.prisma.carePlanAdjustment.findUnique({
      where: { id: adjustmentId },
    });

    if (!adjustment || adjustment.userId !== userId) {
      throw new NotFoundException('Care plan adjustment not found');
    }

    if (adjustment.status !== CarePlanAdjustmentStatus.PENDING) {
      throw new BadRequestException(
        `Adjustment is already ${adjustment.status}`,
      );
    }

    const action = adjustment.proposedAction as unknown as ProposedAdjustmentAction;

    return this.prisma.$transaction(async (tx) => {
      const updatedAdjustment = await tx.carePlanAdjustment.update({
        where: { id: adjustmentId },
        data: {
          status: CarePlanAdjustmentStatus.ACCEPTED,
          decidedAt: new Date(),
          decisionNote: dto?.decisionNote?.trim() || null,
        },
      });

      const targetIds = Array.isArray(action.targetActivityIds)
        ? action.targetActivityIds
        : [];

      const whereClause: Prisma.CarePlanActivityWhereInput = {
        carePlanId: adjustment.carePlanId,
        status: CarePlanActivityStatus.PENDING,
        ...(targetIds.length > 0 ? { id: { in: targetIds } } : {}),
        ...(action.targetCategory ? { category: action.targetCategory } : {}),
      };

      let updatedActivitiesCount = 0;

      if (
        (action.type === 'REDUCE_DURATION' ||
          action.type === 'INCREASE_DURATION') &&
        typeof action.suggestedDuration === 'number'
      ) {
        const res = await tx.carePlanActivity.updateMany({
          where: whereClause,
          data: { estimatedDuration: action.suggestedDuration },
        });
        updatedActivitiesCount = res.count;
      } else if (
        action.type === 'SHIFT_SCHEDULE_TIME' &&
        typeof action.suggestedTime === 'string'
      ) {
        const res = await tx.carePlanActivity.updateMany({
          where: whereClause,
          data: { scheduledTime: action.suggestedTime },
        });
        updatedActivitiesCount = res.count;
      } else if (
        action.type === 'REFINE_CATEGORY_FOCUS' &&
        action.suggestedCategory
      ) {
        const res = await tx.carePlanActivity.updateMany({
          where: whereClause,
          data: { category: action.suggestedCategory },
        });
        updatedActivitiesCount = res.count;
      }

      return {
        adjustment: updatedAdjustment,
        updatedActivitiesCount,
      };
    });
  }

  async rejectAdjustment(
    adjustmentId: string,
    userId: string,
    dto?: DecideAdjustmentDto,
  ) {
    const adjustment = await this.prisma.carePlanAdjustment.findUnique({
      where: { id: adjustmentId },
    });

    if (!adjustment || adjustment.userId !== userId) {
      throw new NotFoundException('Care plan adjustment not found');
    }

    if (adjustment.status !== CarePlanAdjustmentStatus.PENDING) {
      throw new BadRequestException(
        `Adjustment is already ${adjustment.status}`,
      );
    }

    const updatedAdjustment = await this.prisma.carePlanAdjustment.update({
      where: { id: adjustmentId },
      data: {
        status: CarePlanAdjustmentStatus.REJECTED,
        decidedAt: new Date(),
        decisionNote: dto?.decisionNote?.trim() || null,
      },
    });

    return {
      adjustment: updatedAdjustment,
      updatedActivitiesCount: 0,
    };
  }
}
