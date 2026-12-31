import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CarePlanActivityStatus } from '@prisma/client';
import { getIndiaDateKey } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';
import { CarePlansService } from './care-plans.service';
import { RescheduleCarePlanActivityDto } from './dto/reschedule-care-plan-activity.dto';

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TIME_BUCKET_ORDER: Record<string, string> = {
  MORNING: '08:00',
  AFTERNOON: '13:00',
  EVENING: '19:00',
};

function sortableTimeKey(scheduledTime: string | null | undefined): string {
  if (!scheduledTime) return '99:99';
  return TIME_BUCKET_ORDER[scheduledTime] ?? scheduledTime;
}

@Injectable()
export class CarePlanScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly carePlansService: CarePlansService,
  ) {}

  private async verifyOwnedPlan(carePlanId: string, userId: string) {
    const plan = await this.prisma.carePlan.findFirst({
      where: { id: carePlanId, userId },
      select: {
        id: true,
        title: true,
        status: true,
        startDate: true,
        endDate: true,
      },
    });
    if (!plan) {
      throw new NotFoundException('Care plan not found');
    }
    return plan;
  }

  private sortChronologically<
    T extends {
      scheduledDate: Date;
      scheduledTime?: string | null;
      createdAt: Date;
    },
  >(rows: T[]): T[] {
    return [...rows].sort((a, b) => {
      const dateDiff = a.scheduledDate.getTime() - b.scheduledDate.getTime();
      if (dateDiff !== 0) return dateDiff;
      const timeDiff = sortableTimeKey(a.scheduledTime).localeCompare(
        sortableTimeKey(b.scheduledTime),
      );
      if (timeDiff !== 0) return timeDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });
  }

  async listActivities(
    carePlanId: string,
    userId: string,
    filters?: { status?: CarePlanActivityStatus; date?: string },
  ) {
    await this.verifyOwnedPlan(carePlanId, userId);

    if (
      filters?.status !== undefined &&
      !Object.values(CarePlanActivityStatus).includes(filters.status)
    ) {
      throw new BadRequestException('Invalid activity status filter');
    }

    if (filters?.date !== undefined && !DATE_KEY_REGEX.test(filters.date)) {
      throw new BadRequestException('date filter must use YYYY-MM-DD format');
    }

    const rows = await this.prisma.carePlanActivity.findMany({
      where: {
        carePlanId,
        ...(filters?.status ? { status: filters.status } : {}),
      },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    });

    const mapped = this.sortChronologically(rows).map((row) => ({
      ...row,
      scheduledDateKey: getIndiaDateKey(row.scheduledDate),
    }));

    return filters?.date
      ? mapped.filter((item) => item.scheduledDateKey === filters.date)
      : mapped;
  }

  async getTodayActivities(
    carePlanId: string,
    userId: string,
    referenceDate: Date = new Date(),
  ) {
    await this.verifyOwnedPlan(carePlanId, userId);
    const todayKey = getIndiaDateKey(referenceDate);

    const rows = await this.prisma.carePlanActivity.findMany({
      where: { carePlanId },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    });

    const activities = this.sortChronologically(rows)
      .map((row) => ({
        ...row,
        scheduledDateKey: getIndiaDateKey(row.scheduledDate),
      }))
      .filter((row) => row.scheduledDateKey === todayKey);

    return {
      carePlanId,
      date: todayKey,
      timezone: 'Asia/Kolkata',
      activities,
    };
  }

  async getSchedule(carePlanId: string, userId: string) {
    const plan = await this.verifyOwnedPlan(carePlanId, userId);
    const rows = this.sortChronologically(
      await this.prisma.carePlanActivity.findMany({
        where: { carePlanId },
        orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
      }),
    );

    const grouped = new Map<
      string,
      Array<(typeof rows)[number] & { scheduledDateKey: string }>
    >();

    let pending = 0;
    let completed = 0;
    let skipped = 0;

    for (const row of rows) {
      if (row.status === CarePlanActivityStatus.COMPLETED) completed += 1;
      else if (row.status === CarePlanActivityStatus.SKIPPED) skipped += 1;
      else pending += 1;

      const dateKey = getIndiaDateKey(row.scheduledDate);
      const bucket = grouped.get(dateKey) ?? [];
      bucket.push({ ...row, scheduledDateKey: dateKey });
      grouped.set(dateKey, bucket);
    }

    const days = [...grouped.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, activities]) => ({
        date,
        activities,
      }));

    return {
      carePlanId: plan.id,
      title: plan.title,
      status: plan.status,
      startDate: plan.startDate,
      endDate: plan.endDate,
      timezone: 'Asia/Kolkata',
      summary: {
        total: rows.length,
        pending,
        completed,
        skipped,
      },
      days,
    };
  }

  completeActivity(activityId: string, userId: string, feedback?: string) {
    return this.carePlansService.transitionActivityStatus(
      activityId,
      userId,
      CarePlanActivityStatus.COMPLETED,
      feedback,
    );
  }

  skipActivity(activityId: string, userId: string, feedback?: string) {
    return this.carePlansService.transitionActivityStatus(
      activityId,
      userId,
      CarePlanActivityStatus.SKIPPED,
      feedback,
    );
  }

  async rescheduleActivity(
    activityId: string,
    userId: string,
    dto: RescheduleCarePlanActivityDto,
  ) {
    const activity = await this.prisma.carePlanActivity.findUnique({
      where: { id: activityId },
      include: {
        carePlan: {
          select: {
            id: true,
            userId: true,
            startDate: true,
            endDate: true,
          },
        },
      },
    });

    if (!activity || activity.carePlan.userId !== userId) {
      throw new NotFoundException('Care plan activity not found');
    }

    if (activity.status !== CarePlanActivityStatus.PENDING) {
      throw new BadRequestException(
        `Cannot reschedule an activity with status ${activity.status}`,
      );
    }

    const nextDate = new Date(dto.scheduledDate);
    if (Number.isNaN(nextDate.getTime())) {
      throw new BadRequestException('Invalid scheduledDate');
    }

    const nextKey = getIndiaDateKey(nextDate);
    const startKey = getIndiaDateKey(activity.carePlan.startDate);
    const endKey = activity.carePlan.endDate
      ? getIndiaDateKey(activity.carePlan.endDate)
      : null;

    if (nextKey < startKey || (endKey !== null && nextKey > endKey)) {
      throw new BadRequestException(
        'Rescheduled date must fall within the care plan start and end dates',
      );
    }

    try {
      const updated = await this.prisma.carePlanActivity.update({
        where: { id: activityId },
        data: {
          scheduledDate: nextDate,
          ...(dto.scheduledTime !== undefined
            ? { scheduledTime: dto.scheduledTime.trim() || null }
            : {}),
          ...(dto.feedback !== undefined
            ? { feedback: dto.feedback.trim() || null }
            : {}),
        },
      });
      return {
        ...updated,
        scheduledDateKey: getIndiaDateKey(updated.scheduledDate),
      };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 'P2002'
      ) {
        throw new ConflictException(
          'An activity with this title is already scheduled for that date',
        );
      }
      throw error;
    }
  }
}
