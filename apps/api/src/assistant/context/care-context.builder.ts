import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  AssessmentSeverity,
  AssessmentStatus,
  CarePlanStatus,
  RoutineRecurrence,
  TimeOfDay,
} from '@prisma/client';
import { AnalyticsService } from '../../analytics/analytics.service';
import {
  addDaysToDateKey,
  getCarePlanDay,
  getIndiaDateKey,
} from '../../common/utils/date.util';
import { PrismaService } from '../../prisma/prisma.service';
import { RoutinesService } from '../../routines/routines.service';

export const CARE_CONTEXT_TIMEZONE = 'Asia/Kolkata';

const MAX_ROOT_CAUSES = 10;
const MAX_SUGGESTED_TASKS = 10;
const MAX_TODAY_ROUTINES = 30;
const MAX_SHORT_TEXT = 160;
const MAX_DESCRIPTION_TEXT = 400;
const MAX_EXPLANATION_TEXT = 1000;

export interface RecommendedTaskContext {
  title: string;
  timeOfDay?: string;
  recurrence?: string;
}

export interface RecommendedPlanContext {
  title: string;
  durationDays: number | null;
  rationale: string | null;
  suggestedTasks: RecommendedTaskContext[];
}

export interface AssessmentContext {
  id: string;
  score: number;
  severity: AssessmentSeverity;
  status: AssessmentStatus;
  rootCauses: string[];
  recommendedPlan: RecommendedPlanContext | null;
  explanation: string | null;
  brand: {
    name: string;
    slug: string;
  };
  submittedAt: string;
  submittedDateKey: string;
}

export interface CarePlanProgressContext {
  currentDay: number;
  durationDays: number;
  daysRemaining: number;
  percentComplete: number;
  hasStarted: boolean;
}

export interface CarePlanContext {
  id: string;
  title: string;
  description: string | null;
  status: CarePlanStatus;
  durationDays: number;
  startDate: string;
  startDateKey: string;
  endDate: string | null;
  endDateKey: string | null;
  brand: {
    name: string;
    slug: string;
  };
  progress: CarePlanProgressContext;
}

export interface TodayRoutineContext {
  id: string;
  carePlanId: string;
  title: string;
  description: string | null;
  timeOfDay: TimeOfDay;
  recurrence: RoutineRecurrence;
  dayNumber: number;
  isCompleted: boolean;
}

export interface DailyAdherenceContext {
  date: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
}

export type WeeklyAdherenceTrend =
  | 'NO_DATA'
  | 'IMPROVING'
  | 'STEADY'
  | 'DECLINING';

export interface WeeklyProgressContext {
  period: string;
  startDate: string;
  endDate: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
  activeDays: number;
  trend: WeeklyAdherenceTrend;
  today: DailyAdherenceContext;
  yesterday: DailyAdherenceContext | null;
  dailyProgress: DailyAdherenceContext[];
}

export interface CareContext {
  assessment: AssessmentContext | null;
  carePlan: CarePlanContext | null;
  todayRoutines: TodayRoutineContext[];
  weeklyProgress: WeeklyProgressContext;
  generatedAt: string;
  timezone: typeof CARE_CONTEXT_TIMEZONE;
}

function sanitizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  // Strip ASCII control characters (except spaces) and collapse repeated whitespace.
  let cleaned = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    cleaned += code < 32 || code === 127 ? ' ' : value[i];
  }
  const normalized = cleaned.replace(/\s+/g, ' ').trim();

  if (!normalized) {
    return null;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function extractRootCauses(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((entry) => sanitizeText(entry, MAX_SHORT_TEXT))
    .filter((entry): entry is string => entry !== null)
    .slice(0, MAX_ROOT_CAUSES);
}

function extractRecommendedPlan(raw: unknown): RecommendedPlanContext | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const title = sanitizeText(record.title, MAX_SHORT_TEXT);
  if (!title) {
    return null;
  }

  const durationDays =
    typeof record.durationDays === 'number' &&
    Number.isFinite(record.durationDays) &&
    record.durationDays > 0
      ? Math.round(record.durationDays)
      : null;

  const rationale = sanitizeText(record.rationale, MAX_DESCRIPTION_TEXT);

  const suggestedTasks: RecommendedTaskContext[] = Array.isArray(
    record.suggestedTasks,
  )
    ? record.suggestedTasks
        .map((task): RecommendedTaskContext | null => {
          if (typeof task !== 'object' || task === null || Array.isArray(task)) {
            return null;
          }
          const t = task as Record<string, unknown>;
          const taskTitle = sanitizeText(t.title, MAX_SHORT_TEXT);
          if (!taskTitle) {
            return null;
          }
          const timeOfDay = sanitizeText(t.timeOfDay, 32) ?? undefined;
          const recurrence = sanitizeText(t.recurrence, 32) ?? undefined;
          return {
            title: taskTitle,
            ...(timeOfDay ? { timeOfDay } : {}),
            ...(recurrence ? { recurrence } : {}),
          };
        })
        .filter((task): task is RecommendedTaskContext => task !== null)
        .slice(0, MAX_SUGGESTED_TASKS)
    : [];

  return {
    title,
    durationDays,
    rationale,
    suggestedTasks,
  };
}

function computeWeeklyTrend(
  dailyProgress: DailyAdherenceContext[],
  totalTasks: number,
): { activeDays: number; trend: WeeklyAdherenceTrend } {
  const daysWithTasks = dailyProgress.filter((day) => day.totalTasks > 0);
  const activeDays = daysWithTasks.length;

  if (totalTasks === 0 || activeDays === 0) {
    return { activeDays: 0, trend: 'NO_DATA' };
  }

  if (activeDays === 1) {
    return { activeDays, trend: 'STEADY' };
  }

  const midpoint = Math.floor(activeDays / 2);
  const earlier = daysWithTasks.slice(0, midpoint);
  const recent = daysWithTasks.slice(midpoint);

  const avg = (items: DailyAdherenceContext[]) =>
    items.reduce((sum, item) => sum + item.adherenceRate, 0) / items.length;

  const delta = avg(recent) - avg(earlier);

  if (delta >= 10) {
    return { activeDays, trend: 'IMPROVING' };
  }
  if (delta <= -10) {
    return { activeDays, trend: 'DECLINING' };
  }
  return { activeDays, trend: 'STEADY' };
}

function buildEmptyWeeklyProgress(todayKey: string): WeeklyProgressContext {
  return {
    period: 'LAST_7_DAYS',
    startDate: addDaysToDateKey(todayKey, -6),
    endDate: todayKey,
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    adherenceRate: 0,
    activeDays: 0,
    trend: 'NO_DATA',
    today: {
      date: todayKey,
      totalTasks: 0,
      completedTasks: 0,
      pendingTasks: 0,
      adherenceRate: 0,
    },
    yesterday: null,
    dailyProgress: [],
  };
}

/**
 * Builds a structured, privacy-conscious personal health context strictly scoped
 * to an authenticated userId obtained from trusted backend code (never client body).
 */
@Injectable()
export class CareContextBuilder {
  private readonly logger = new Logger(CareContextBuilder.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly routinesService: RoutinesService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  async build(userId: string, now: Date = new Date()): Promise<CareContext> {
    const normalizedUserId = userId?.trim();
    if (!normalizedUserId) {
      throw new BadRequestException('Authenticated userId is required');
    }

    const todayKey = getIndiaDateKey(now);

    const [assessment, carePlan, todayRoutines, weeklyProgress] =
      await Promise.all([
        this.loadLatestAssessment(normalizedUserId),
        this.loadActiveCarePlan(normalizedUserId, now, todayKey),
        this.loadTodayRoutines(normalizedUserId),
        this.loadWeeklyProgress(normalizedUserId, todayKey),
      ]);

    return {
      assessment,
      carePlan,
      todayRoutines,
      weeklyProgress,
      generatedAt: now.toISOString(),
      timezone: CARE_CONTEXT_TIMEZONE,
    };
  }

  private async loadLatestAssessment(
    userId: string,
  ): Promise<AssessmentContext | null> {
    try {
      // Deliberately omit `answers` so free-text `answers.notes` never leaves PostgreSQL.
      const latest = await this.prisma.assessment.findFirst({
        where: { userId },
        orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          score: true,
          severity: true,
          status: true,
          rootCauses: true,
          recommendedPlan: true,
          explanation: true,
          submittedAt: true,
          brand: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      });

      if (!latest) {
        return null;
      }

      return {
        id: latest.id,
        score: latest.score,
        severity: latest.severity,
        status: latest.status,
        rootCauses: extractRootCauses(latest.rootCauses),
        recommendedPlan: extractRecommendedPlan(latest.recommendedPlan),
        explanation: sanitizeText(latest.explanation, MAX_EXPLANATION_TEXT),
        brand: {
          name: sanitizeText(latest.brand.name, MAX_SHORT_TEXT) ?? 'HealthJourney',
          slug: sanitizeText(latest.brand.slug, MAX_SHORT_TEXT) ?? 'default',
        },
        submittedAt: latest.submittedAt.toISOString(),
        submittedDateKey: getIndiaDateKey(latest.submittedAt),
      };
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'care_context_section_failed',
          section: 'assessment',
        }),
      );
      return null;
    }
  }

  private async loadActiveCarePlan(
    userId: string,
    now: Date,
    todayKey: string,
  ): Promise<CarePlanContext | null> {
    try {
      // Filter overdue plans read-side to match CarePlansService expiry semantics without mutating DB here.
      const plan = await this.prisma.carePlan.findFirst({
        where: {
          userId,
          status: CarePlanStatus.ACTIVE,
          OR: [{ endDate: null }, { endDate: { gte: now } }],
        },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          durationDays: true,
          startDate: true,
          endDate: true,
          brand: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      });

      if (!plan) {
        return null;
      }

      const rawDay = getCarePlanDay(plan.startDate, todayKey);
      const hasStarted = rawDay >= 1;
      const currentDay = Math.max(0, Math.min(plan.durationDays, rawDay));
      const daysRemaining = Math.max(0, plan.durationDays - currentDay);
      const percentComplete =
        plan.durationDays > 0
          ? Math.min(
              100,
              Math.max(0, Math.round((currentDay / plan.durationDays) * 100)),
            )
          : 0;

      return {
        id: plan.id,
        title: sanitizeText(plan.title, MAX_SHORT_TEXT) ?? 'Active care plan',
        description: sanitizeText(plan.description, MAX_DESCRIPTION_TEXT),
        status: plan.status,
        durationDays: plan.durationDays,
        startDate: plan.startDate.toISOString(),
        startDateKey: getIndiaDateKey(plan.startDate),
        endDate: plan.endDate ? plan.endDate.toISOString() : null,
        endDateKey: plan.endDate ? getIndiaDateKey(plan.endDate) : null,
        brand: {
          name: sanitizeText(plan.brand?.name, MAX_SHORT_TEXT) ?? 'HealthJourney',
          slug: sanitizeText(plan.brand?.slug, MAX_SHORT_TEXT) ?? 'default',
        },
        progress: {
          currentDay,
          durationDays: plan.durationDays,
          daysRemaining,
          percentComplete,
          hasStarted,
        },
      };
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'care_context_section_failed',
          section: 'carePlan',
        }),
      );
      return null;
    }
  }

  private async loadTodayRoutines(
    userId: string,
  ): Promise<TodayRoutineContext[]> {
    try {
      // Reuse RoutinesService to avoid duplicating recurrence, endDay, or timezone logic.
      const tasks = await this.routinesService.findAll(userId);

      return tasks.slice(0, MAX_TODAY_ROUTINES).map((task) => ({
        id: task.id,
        carePlanId: task.carePlanId,
        title: sanitizeText(task.title, MAX_SHORT_TEXT) ?? 'Routine task',
        description: sanitizeText(task.description, MAX_DESCRIPTION_TEXT),
        timeOfDay: task.timeOfDay,
        recurrence: task.recurrence,
        dayNumber: task.dayNumber,
        isCompleted: task.completions.some((c) => c.isCompleted),
      }));
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'care_context_section_failed',
          section: 'todayRoutines',
        }),
      );
      return [];
    }
  }

  private async loadWeeklyProgress(
    userId: string,
    todayKey: string,
  ): Promise<WeeklyProgressContext> {
    try {
      // Reuse AnalyticsService to avoid duplicating 7-day adherence calculations.
      const weekly = await this.analyticsService.getWeeklyAdherence(userId);
      const dailyProgress = weekly.dailyProgress.map((day) => ({
        date: day.date,
        totalTasks: day.totalTasks,
        completedTasks: day.completedTasks,
        pendingTasks: day.pendingTasks,
        adherenceRate: day.adherenceRate,
      }));
      const { activeDays, trend } = computeWeeklyTrend(
        dailyProgress,
        weekly.totalTasks,
      );
      const yesterday =
        dailyProgress.length >= 2
          ? dailyProgress[dailyProgress.length - 2]
          : null;

      return {
        period: weekly.period,
        startDate: weekly.startDate,
        endDate: weekly.endDate,
        totalTasks: weekly.totalTasks,
        completedTasks: weekly.completedTasks,
        pendingTasks: weekly.pendingTasks,
        adherenceRate: weekly.adherenceRate,
        activeDays,
        trend,
        today: {
          date: weekly.today.date,
          totalTasks: weekly.today.totalTasks,
          completedTasks: weekly.today.completedTasks,
          pendingTasks: weekly.today.pendingTasks,
          adherenceRate: weekly.today.adherenceRate,
        },
        yesterday,
        dailyProgress,
      };
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'care_context_section_failed',
          section: 'weeklyProgress',
        }),
      );
      return buildEmptyWeeklyProgress(todayKey);
    }
  }
}
