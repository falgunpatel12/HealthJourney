import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { CarePlanProgressService } from '../care-plans/care-plan-progress.service';
import {
  getZonedDateTimeParts,
  isWithinQuietHours,
  resolveScheduledMinutes,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';

const STREAK_MILESTONES = [3, 7, 14, 30] as const;

const CATEGORY_REMINDER_COPY: Record<
  CarePlanActivityCategory,
  { title: string; body: string }
> = {
  FITNESS: {
    title: 'Time for movement',
    body: 'You have an upcoming movement activity in your care plan.',
  },
  HYDRATION: {
    title: 'Hydration check-in',
    body: 'A quick hydration reminder from your daily care plan.',
  },
  MINDFULNESS: {
    title: 'Mindfulness moment',
    body: 'Take a few calm minutes for your scheduled mindfulness activity.',
  },
  GENERAL_WELLNESS: {
    title: 'Your wellness reminder',
    body: 'You have a scheduled wellness activity waiting in your care plan.',
  },
  NUTRITION: {
    title: 'Nutrition learning reminder',
    body: 'Your scheduled nutrition education activity is ready in your care plan.',
  },
  SLEEP: {
    title: 'Rest & recovery reminder',
    body: 'Your sleep and recovery routine is coming up in your care plan.',
  },
  STRESS: {
    title: 'Calm & reset reminder',
    body: 'You have a scheduled stress-reset activity in your care plan.',
  },
  HABITS: {
    title: 'Daily habit reminder',
    body: 'You have a scheduled habit activity waiting in your care plan.',
  },
  CONSISTENCY: {
    title: 'Consistency check-in',
    body: 'A gentle reminder for your scheduled care-plan routine.',
  },
};

interface EffectivePreference {
  pushEnabled: boolean;
  inAppEnabled: boolean;
  activityReminders: boolean;
  streakMilestones: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
}

function resolveChannel(prefs: EffectivePreference): NotificationChannel | null {
  if (prefs.pushEnabled && prefs.inAppEnabled) return NotificationChannel.BOTH;
  if (prefs.pushEnabled) return NotificationChannel.PUSH;
  if (prefs.inAppEnabled) return NotificationChannel.IN_APP;
  return null;
}

function safeTimezone(tz?: string | null): string {
  if (!tz) return 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

@Injectable()
export class CarePlanReminderService {
  private readonly logger = new Logger(CarePlanReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly progressService: CarePlanProgressService,
  ) {}

  private getLeadMinutes(): number {
    const raw = Number(
      this.configService.get<string | number>('REMINDER_LEAD_MINUTES', 15),
    );
    return Number.isInteger(raw) && raw >= 0 && raw <= 180 ? raw : 15;
  }

  private getGraceMinutes(): number {
    const raw = Number(
      this.configService.get<string | number>(
        'MISSED_ACTIVITY_GRACE_MINUTES',
        60,
      ),
    );
    return Number.isInteger(raw) && raw >= 15 && raw <= 720 ? raw : 60;
  }

  private getPlannerLimit(): number {
    const raw = Number(
      this.configService.get<string | number>(
        'REMINDER_PLANNER_BATCH_SIZE',
        100,
      ),
    );
    return Number.isInteger(raw) && raw > 0 && raw <= 500 ? raw : 100;
  }

  private async getUserPreferenceMap(
    userIds: string[],
  ): Promise<Map<string, EffectivePreference>> {
    const uniqueIds = [...new Set(userIds)];
    const map = new Map<string, EffectivePreference>();
    if (uniqueIds.length === 0) return map;

    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId: { in: uniqueIds } },
      select: {
        userId: true,
        pushEnabled: true,
        inAppEnabled: true,
        activityReminders: true,
        streakMilestones: true,
        quietHoursStart: true,
        quietHoursEnd: true,
        timezone: true,
      },
    });

    const byUser = new Map(rows.map((r) => [r.userId, r]));
    for (const userId of uniqueIds) {
      const row = byUser.get(userId);
      map.set(userId, {
        pushEnabled: row?.pushEnabled ?? true,
        inAppEnabled: row?.inAppEnabled ?? true,
        activityReminders: row?.activityReminders ?? true,
        streakMilestones: row?.streakMilestones ?? true,
        quietHoursStart: row?.quietHoursStart ?? null,
        quietHoursEnd: row?.quietHoursEnd ?? null,
        timezone: safeTimezone(row?.timezone),
      });
    }
    return map;
  }

  private async createIdempotentNotification(input: {
    userId: string;
    type: NotificationType;
    channel: NotificationChannel;
    title: string;
    body: string;
    deepLink: Record<string, unknown>;
    idempotencyKey: string;
    scheduledFor: Date;
  }): Promise<boolean> {
    try {
      await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          channel: input.channel,
          status: NotificationStatus.PENDING,
          title: input.title,
          body: input.body,
          deepLink: input.deepLink as Prisma.InputJsonValue,
          idempotencyKey: input.idempotencyKey,
          scheduledFor: input.scheduledFor,
        },
      });
      return true;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }

  async planUpcomingActivityReminders(
    referenceDate: Date = new Date(),
  ): Promise<{ created: number }> {
    const leadMinutes = this.getLeadMinutes();
    const limit = this.getPlannerLimit();

    const activities = await this.prisma.carePlanActivity.findMany({
      where: {
        status: CarePlanActivityStatus.PENDING,
        carePlan: {
          status: CarePlanStatus.ACTIVE,
        },
      },
      take: limit,
      orderBy: [{ scheduledDate: 'asc' }],
      select: {
        id: true,
        category: true,
        scheduledDate: true,
        scheduledTime: true,
        carePlan: {
          select: {
            id: true,
            userId: true,
          },
        },
      },
    });

    if (activities.length === 0) return { created: 0 };

    const prefMap = await this.getUserPreferenceMap(
      activities.map((a) => a.carePlan.userId),
    );

    let created = 0;
    for (const activity of activities) {
      const userId = activity.carePlan.userId;
      const prefs = prefMap.get(userId);
      if (!prefs || !prefs.activityReminders) continue;

      const channel = resolveChannel(prefs);
      if (!channel) continue;

      const nowLocal = getZonedDateTimeParts(referenceDate, prefs.timezone);
      const activityLocal = getZonedDateTimeParts(
        activity.scheduledDate,
        prefs.timezone,
      );

      if (activityLocal.dateKey !== nowLocal.dateKey) continue;
      if (
        isWithinQuietHours(
          nowLocal.minutesOfDay,
          prefs.quietHoursStart,
          prefs.quietHoursEnd,
        )
      ) {
        continue;
      }

      const scheduledMinutes = resolveScheduledMinutes(activity.scheduledTime);
      const reminderStart = scheduledMinutes - leadMinutes;
      if (
        nowLocal.minutesOfDay < reminderStart ||
        nowLocal.minutesOfDay > scheduledMinutes
      ) {
        continue;
      }

      const copy =
        CATEGORY_REMINDER_COPY[activity.category] ??
        CATEGORY_REMINDER_COPY.GENERAL_WELLNESS;

      const inserted = await this.createIdempotentNotification({
        userId,
        type: NotificationType.ACTIVITY_REMINDER,
        channel,
        title: copy.title,
        body: copy.body,
        deepLink: {
          tab: 'careplan',
          view: 'today',
          carePlanId: activity.carePlan.id,
          activityId: activity.id,
        },
        idempotencyKey: `activity-reminder:${activity.id}:${activityLocal.dateKey}`,
        scheduledFor: referenceDate,
      });

      if (inserted) created += 1;
    }

    return { created };
  }

  async planMissedActivityReminders(
    referenceDate: Date = new Date(),
  ): Promise<{ created: number }> {
    const graceMinutes = this.getGraceMinutes();
    const limit = this.getPlannerLimit();

    const activities = await this.prisma.carePlanActivity.findMany({
      where: {
        status: CarePlanActivityStatus.PENDING,
        carePlan: {
          status: CarePlanStatus.ACTIVE,
        },
      },
      take: limit,
      orderBy: [{ scheduledDate: 'asc' }],
      select: {
        id: true,
        scheduledDate: true,
        scheduledTime: true,
        carePlan: {
          select: {
            id: true,
            userId: true,
          },
        },
      },
    });

    if (activities.length === 0) return { created: 0 };

    const prefMap = await this.getUserPreferenceMap(
      activities.map((a) => a.carePlan.userId),
    );

    let created = 0;
    for (const activity of activities) {
      const userId = activity.carePlan.userId;
      const prefs = prefMap.get(userId);
      if (!prefs || !prefs.activityReminders) continue;

      const channel = resolveChannel(prefs);
      if (!channel) continue;

      const nowLocal = getZonedDateTimeParts(referenceDate, prefs.timezone);
      const activityLocal = getZonedDateTimeParts(
        activity.scheduledDate,
        prefs.timezone,
      );

      if (activityLocal.dateKey !== nowLocal.dateKey) continue;
      if (
        isWithinQuietHours(
          nowLocal.minutesOfDay,
          prefs.quietHoursStart,
          prefs.quietHoursEnd,
        )
      ) {
        continue;
      }

      const scheduledMinutes = resolveScheduledMinutes(activity.scheduledTime);
      if (nowLocal.minutesOfDay < scheduledMinutes + graceMinutes) {
        continue;
      }

      const inserted = await this.createIdempotentNotification({
        userId,
        type: NotificationType.MISSED_ACTIVITY_NUDGE,
        channel,
        title: 'Gentle routine check-in',
        body: 'You still have a scheduled wellness activity in your care plan if you have time today.',
        deepLink: {
          tab: 'careplan',
          view: 'today',
          carePlanId: activity.carePlan.id,
          activityId: activity.id,
        },
        idempotencyKey: `missed-activity:${activity.id}:${activityLocal.dateKey}`,
        scheduledFor: referenceDate,
      });

      if (inserted) created += 1;
    }

    return { created };
  }

  async planStreakMilestoneNotifications(
    referenceDate: Date = new Date(),
  ): Promise<{ created: number }> {
    const limit = this.getPlannerLimit();

    const plans = await this.prisma.carePlan.findMany({
      where: { status: CarePlanStatus.ACTIVE },
      take: limit,
      orderBy: { updatedAt: 'desc' },
      select: { id: true, userId: true },
    });

    if (plans.length === 0) return { created: 0 };

    const prefMap = await this.getUserPreferenceMap(plans.map((p) => p.userId));
    let created = 0;

    for (const plan of plans) {
      const prefs = prefMap.get(plan.userId);
      if (!prefs || !prefs.streakMilestones) continue;

      const channel = resolveChannel(prefs);
      if (!channel) continue;

      const nowLocal = getZonedDateTimeParts(referenceDate, prefs.timezone);
      if (
        isWithinQuietHours(
          nowLocal.minutesOfDay,
          prefs.quietHoursStart,
          prefs.quietHoursEnd,
        )
      ) {
        continue;
      }

      const progress = await this.progressService.getPlanProgress(
        plan.id,
        plan.userId,
        referenceDate,
      );

      if (progress.overall.total === 0 || progress.streaks.currentStreak < 3) {
        continue;
      }

      for (const milestone of STREAK_MILESTONES) {
        if (progress.streaks.currentStreak >= milestone) {
          const inserted = await this.createIdempotentNotification({
            userId: plan.userId,
            type: NotificationType.STREAK_MILESTONE,
            channel,
            title: `${milestone}-day care-plan streak!`,
            body: `You have stayed consistent with your care plan for ${milestone} days.`,
            deepLink: {
              tab: 'careplan',
              view: 'progress',
              carePlanId: plan.id,
            },
            idempotencyKey: `streak-milestone:${plan.userId}:${plan.id}:${milestone}`,
            scheduledFor: referenceDate,
          });
          if (inserted) created += 1;
        }
      }
    }

    return { created };
  }

  async cancelPendingRemindersForActivity(
    activityId: string,
    userId: string,
  ): Promise<number> {
    const res = await this.prisma.notification.updateMany({
      where: {
        userId,
        status: NotificationStatus.PENDING,
        OR: [
          { idempotencyKey: { startsWith: `activity-reminder:${activityId}:` } },
          { idempotencyKey: { startsWith: `missed-activity:${activityId}:` } },
        ],
      },
      data: {
        status: NotificationStatus.CANCELLED,
      },
    });
    return res.count;
  }

  async runReminderPlanningCycle(referenceDate: Date = new Date()): Promise<{
    upcomingCreated: number;
    missedCreated: number;
    streakCreated: number;
  }> {
    let upcomingCreated = 0;
    let missedCreated = 0;
    let streakCreated = 0;

    try {
      const res = await this.planUpcomingActivityReminders(referenceDate);
      upcomingCreated = res.created;
    } catch (error) {
      this.logger.error(
        `Upcoming reminder planning error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    }

    try {
      const res = await this.planMissedActivityReminders(referenceDate);
      missedCreated = res.created;
    } catch (error) {
      this.logger.error(
        `Missed reminder planning error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    }

    try {
      const res = await this.planStreakMilestoneNotifications(referenceDate);
      streakCreated = res.created;
    } catch (error) {
      this.logger.error(
        `Streak milestone planning error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    }

    return { upcomingCreated, missedCreated, streakCreated };
  }
}
