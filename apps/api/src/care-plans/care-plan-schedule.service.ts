import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CarePlanActivityStatus } from '@prisma/client';
import { getIndiaDateKey } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';
import { CarePlansService } from './care-plans.service';

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

    const mapped = rows.map((row) => ({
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

    const activities = rows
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
    const rows = await this.prisma.carePlanActivity.findMany({
      where: { carePlanId },
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    });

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
}
