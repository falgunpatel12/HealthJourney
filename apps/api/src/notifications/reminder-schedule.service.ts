import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
  ReminderFrequency,
} from '@prisma/client';
import {
  getZonedDateTimeParts,
  isWithinQuietHours,
  parseTimeToMinutes,
  resolveScheduledMinutes,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateReminderScheduleDto } from './dto/create-reminder-schedule.dto';
import type { UpdateReminderScheduleDto } from './dto/update-reminder-schedule.dto';

const MAX_SCHEDULES_PER_USER = 20;
const CUSTOM_REMINDER_PLANNER_LIMIT = 200;
const CANDIDATE_SLOTS = [
  { time: '07:30', label: 'Early Morning' },
  { time: '08:30', label: 'Morning Routine' },
  { time: '10:30', label: 'Mid-Morning Break' },
  { time: '13:00', label: 'Afternoon Check-In' },
  { time: '16:30', label: 'Late Afternoon Reset' },
  { time: '19:30', label: 'Evening Wind-Down' },
  { time: '20:30', label: 'Pre-Sleep Calm' },
] as const;

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getZonedDayOfWeek(date: Date, timeZone: string): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  }).format(date);
  return WEEKDAY_MAP[weekday] ?? date.getUTCDay();
}

function assertValidTimezone(tz: string): string {
  const trimmed = tz.trim();
  if (!trimmed) {
    throw new BadRequestException('timezone cannot be empty');
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return trimmed;
  } catch {
    throw new BadRequestException(`Invalid IANA timezone: ${trimmed}`);
  }
}

function normalizeDaysOfWeek(
  frequency: ReminderFrequency,
  days?: number[],
): number[] {
  const unique = [...new Set(days ?? [])].sort((a, b) => a - b);
  if (frequency === ReminderFrequency.DAILY) {
    return [];
  }
  if (unique.length === 0) {
    throw new BadRequestException(
      `daysOfWeek must include at least one day (0-6) for ${frequency} reminders`,
    );
  }
  return unique;
}

@Injectable()
export class ReminderScheduleService {
  private readonly logger = new Logger(ReminderScheduleService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createSchedule(userId: string, dto: CreateReminderScheduleDto) {
    const existingCount = await this.prisma.reminderSchedule.count({
      where: { userId },
    });
    if (existingCount >= MAX_SCHEDULES_PER_USER) {
      throw new BadRequestException(
        `Maximum of ${MAX_SCHEDULES_PER_USER} custom reminder schedules reached`,
      );
    }

    const frequency = dto.frequency ?? ReminderFrequency.DAILY;
    const daysOfWeek = normalizeDaysOfWeek(frequency, dto.daysOfWeek);

    let timezone = dto.timezone;
    if (!timezone) {
      const pref = await this.prisma.notificationPreference.findUnique({
        where: { userId },
        select: { timezone: true },
      });
      timezone = pref?.timezone ?? 'Asia/Kolkata';
    }
    const validTimezone = assertValidTimezone(timezone);

    return this.prisma.reminderSchedule.create({
      data: {
        userId,
        title: dto.title.trim(),
        category: dto.category ?? CarePlanActivityCategory.GENERAL_WELLNESS,
        frequency,
        reminderTime: dto.reminderTime.trim(),
        daysOfWeek,
        timezone: validTimezone,
        isPaused: false,
      },
    });
  }

  async listSchedules(userId: string) {
    return this.prisma.reminderSchedule.findMany({
      where: { userId },
      orderBy: [{ isPaused: 'asc' }, { reminderTime: 'asc' }, { createdAt: 'desc' }],
    });
  }

  private async verifyOwnedSchedule(id: string, userId: string) {
    const schedule = await this.prisma.reminderSchedule.findFirst({
      where: { id, userId },
    });
    if (!schedule) {
      throw new NotFoundException('Reminder schedule not found');
    }
    return schedule;
  }

  private async cancelPendingForSchedule(scheduleId: string, userId: string) {
    await this.prisma.notification.updateMany({
      where: {
        userId,
        status: NotificationStatus.PENDING,
        idempotencyKey: { startsWith: `custom-reminder:${scheduleId}:` },
      },
      data: { status: NotificationStatus.CANCELLED },
    });
  }

  async updateSchedule(
    id: string,
    userId: string,
    dto: UpdateReminderScheduleDto,
  ) {
    const existing = await this.verifyOwnedSchedule(id, userId);

    const nextFrequency = dto.frequency ?? existing.frequency;
    const nextDays =
      dto.daysOfWeek !== undefined || dto.frequency !== undefined
        ? normalizeDaysOfWeek(
            nextFrequency,
            dto.daysOfWeek ?? existing.daysOfWeek,
          )
        : existing.daysOfWeek;

    const nextTimezone =
      dto.timezone !== undefined
        ? assertValidTimezone(dto.timezone)
        : existing.timezone;

    const updated = await this.prisma.reminderSchedule.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        frequency: nextFrequency,
        daysOfWeek: nextDays,
        ...(dto.reminderTime !== undefined
          ? { reminderTime: dto.reminderTime.trim() }
          : {}),
        timezone: nextTimezone,
      },
    });

    await this.cancelPendingForSchedule(id, userId);
    return updated;
  }

  async pauseSchedule(id: string, userId: string) {
    await this.verifyOwnedSchedule(id, userId);
    const updated = await this.prisma.reminderSchedule.update({
      where: { id },
      data: { isPaused: true },
    });
    await this.cancelPendingForSchedule(id, userId);
    return updated;
  }

  async resumeSchedule(id: string, userId: string) {
    await this.verifyOwnedSchedule(id, userId);
    return this.prisma.reminderSchedule.update({
      where: { id },
      data: { isPaused: false },
    });
  }

  async deleteSchedule(id: string, userId: string) {
    await this.verifyOwnedSchedule(id, userId);
    await this.cancelPendingForSchedule(id, userId);
    await this.prisma.reminderSchedule.delete({ where: { id } });
    return { deleted: true, id };
  }

  async getSuggestedTimes(userId: string) {
    const [prefs, activeActivities, existingSchedules] = await Promise.all([
      this.prisma.notificationPreference.findUnique({
        where: { userId },
        select: {
          timezone: true,
          quietHoursStart: true,
          quietHoursEnd: true,
        },
      }),
      this.prisma.carePlanActivity.findMany({
        where: {
          status: CarePlanActivityStatus.PENDING,
          carePlan: { userId, status: CarePlanStatus.ACTIVE },
        },
        take: 50,
        select: { scheduledTime: true },
      }),
      this.prisma.reminderSchedule.findMany({
        where: { userId, isPaused: false },
        select: { reminderTime: true },
      }),
    ]);

    const timezone = prefs?.timezone ?? 'Asia/Kolkata';
    const quietHoursStart = prefs?.quietHoursStart ?? null;
    const quietHoursEnd = prefs?.quietHoursEnd ?? null;

    const occupiedMinutes: number[] = [];
    for (const act of activeActivities) {
      if (act.scheduledTime) {
        occupiedMinutes.push(resolveScheduledMinutes(act.scheduledTime));
      }
    }
    for (const sched of existingSchedules) {
      const m = parseTimeToMinutes(sched.reminderTime);
      if (m !== null) occupiedMinutes.push(m);
    }

    const suggestions = CANDIDATE_SLOTS.filter((slot) => {
      const mins = parseTimeToMinutes(slot.time)!;
      if (isWithinQuietHours(mins, quietHoursStart, quietHoursEnd)) {
        return false;
      }
      const hasConflict = occupiedMinutes.some(
        (occ) => Math.abs(occ - mins) < 30,
      );
      return !hasConflict;
    }).map((slot) => ({
      time: slot.time,
      label: slot.label,
      reason: 'Open slot outside quiet hours and existing activities',
      isConfirmedSchedule: false,
    }));

    return {
      timezone,
      quietHoursStart,
      quietHoursEnd,
      suggestions: suggestions.slice(0, 4),
    };
  }

  async planCustomReminderNotifications(
    referenceDate: Date = new Date(),
  ): Promise<{ created: number }> {
    const schedules = await this.prisma.reminderSchedule.findMany({
      where: { isPaused: false },
      take: CUSTOM_REMINDER_PLANNER_LIMIT,
      orderBy: [{ reminderTime: 'asc' }],
    });

    if (schedules.length === 0) return { created: 0 };

    const userIds = [...new Set(schedules.map((s) => s.userId))];
    const prefsRows = await this.prisma.notificationPreference.findMany({
      where: { userId: { in: userIds } },
    });
    const prefByUser = new Map(prefsRows.map((p) => [p.userId, p]));

    let created = 0;

    for (const schedule of schedules) {
      const prefs = prefByUser.get(schedule.userId);
      if (prefs && !prefs.activityReminders) continue;

      const pushEnabled = prefs?.pushEnabled ?? true;
      const inAppEnabled = prefs?.inAppEnabled ?? true;
      const channel =
        pushEnabled && inAppEnabled
          ? NotificationChannel.BOTH
          : pushEnabled
            ? NotificationChannel.PUSH
            : inAppEnabled
              ? NotificationChannel.IN_APP
              : null;
      if (!channel) continue;

      const tz = schedule.timezone || prefs?.timezone || 'Asia/Kolkata';
      let local: { dateKey: string; minutesOfDay: number };
      let dayOfWeek: number;
      try {
        local = getZonedDateTimeParts(referenceDate, tz);
        dayOfWeek = getZonedDayOfWeek(referenceDate, tz);
      } catch {
        local = getZonedDateTimeParts(referenceDate, 'Asia/Kolkata');
        dayOfWeek = getZonedDayOfWeek(referenceDate, 'Asia/Kolkata');
      }

      if (
        isWithinQuietHours(
          local.minutesOfDay,
          prefs?.quietHoursStart ?? null,
          prefs?.quietHoursEnd ?? null,
        )
      ) {
        continue;
      }

      if (
        schedule.frequency !== ReminderFrequency.DAILY &&
        !schedule.daysOfWeek.includes(dayOfWeek)
      ) {
        continue;
      }

      const targetMinutes = parseTimeToMinutes(schedule.reminderTime);
      if (targetMinutes === null) continue;

      if (
        local.minutesOfDay < targetMinutes ||
        local.minutesOfDay > targetMinutes + 15
      ) {
        continue;
      }

      const idempotencyKey = `custom-reminder:${schedule.id}:${local.dateKey}`;
      try {
        await this.prisma.notification.create({
          data: {
            userId: schedule.userId,
            type: NotificationType.ACTIVITY_REMINDER,
            channel,
            status: NotificationStatus.PENDING,
            title: schedule.title,
            body: 'Scheduled wellness reminder from your HealthJourney routine.',
            deepLink: {
              tab: 'careplan',
              view: 'reminders',
              scheduleId: schedule.id,
            } as Prisma.InputJsonValue,
            idempotencyKey,
            scheduledFor: referenceDate,
          },
        });
        await this.prisma.reminderSchedule.update({
          where: { id: schedule.id },
          data: { lastTriggeredDateKey: local.dateKey },
        });
        created += 1;
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error as { code?: unknown }).code === 'P2002'
        ) {
          continue;
        }
        this.logger.warn(
          `Custom reminder creation failed for schedule ${schedule.id}: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }

    return { created };
  }
}
