import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanStatus,
} from '@prisma/client';
import {
  addDaysToDateKey,
  getIndiaDateKey,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';

export interface ProgressBucket {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  completionRate: number;
}

export interface CategoryProgressItem extends ProgressBucket {
  category: CarePlanActivityCategory;
}

export interface CarePlanProgressResponse {
  carePlanId: string;
  title: string;
  status: CarePlanStatus;
  timezone: string;
  asOfDate: string;
  daily: ProgressBucket & { date: string };
  weekly: ProgressBucket & { startDate: string; endDate: string };
  monthly: ProgressBucket & { startDate: string; endDate: string };
  overall: ProgressBucket;
  streaks: {
    currentStreak: number;
    bestStreak: number;
  };
  byCategory: CategoryProgressItem[];
}

function buildBucket(
  items: Array<{ status: CarePlanActivityStatus }>,
): ProgressBucket {
  let completed = 0;
  let skipped = 0;
  let pending = 0;

  for (const item of items) {
    if (item.status === CarePlanActivityStatus.COMPLETED) completed += 1;
    else if (item.status === CarePlanActivityStatus.SKIPPED) skipped += 1;
    else pending += 1;
  }

  const total = items.length;
  const completionRate =
    total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    total,
    completed,
    skipped,
    pending,
    completionRate,
  };
}

function computeStreaks(
  activities: Array<{
    scheduledDateKey: string;
    status: CarePlanActivityStatus;
  }>,
  todayKey: string,
): { currentStreak: number; bestStreak: number } {
  const byDate = new Map<string, Array<{ status: CarePlanActivityStatus }>>();
  for (const activity of activities) {
    if (activity.scheduledDateKey > todayKey) continue;
    const list = byDate.get(activity.scheduledDateKey) ?? [];
    list.push({ status: activity.status });
    byDate.set(activity.scheduledDateKey, list);
  }

  const adherentDates = new Set<string>();
  for (const [dateKey, dayItems] of byDate.entries()) {
    const completedCount = dayItems.filter(
      (i) => i.status === CarePlanActivityStatus.COMPLETED,
    ).length;
    const pendingCount = dayItems.filter(
      (i) => i.status === CarePlanActivityStatus.PENDING,
    ).length;
    if (completedCount > 0 && pendingCount === 0) {
      adherentDates.add(dateKey);
    }
  }

  const sortedAdherent = [...adherentDates].sort((a, b) => a.localeCompare(b));
  let bestStreak = 0;
  let running = 0;
  let prevKey: string | null = null;

  for (const key of sortedAdherent) {
    if (prevKey && addDaysToDateKey(prevKey, 1) === key) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) {
      bestStreak = running;
    }
    prevKey = key;
  }

  let currentStreak = 0;
  let cursor = adherentDates.has(todayKey)
    ? todayKey
    : addDaysToDateKey(todayKey, -1);

  while (adherentDates.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  return { currentStreak, bestStreak };
}

@Injectable()
export class CarePlanProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlanProgress(
    carePlanId: string,
    userId: string,
    referenceDate: Date = new Date(),
  ): Promise<CarePlanProgressResponse> {
    const plan = await this.prisma.carePlan.findFirst({
      where: { id: carePlanId, userId },
      select: {
        id: true,
        title: true,
        status: true,
      },
    });

    if (!plan) {
      throw new NotFoundException('Care plan not found');
    }

    const activities = await this.prisma.carePlanActivity.findMany({
      where: { carePlanId },
      select: {
        category: true,
        status: true,
        scheduledDate: true,
      },
    });

    return this.buildProgressResponse(plan, activities, referenceDate);
  }

  private buildProgressResponse(
    plan: { id: string; title: string; status: CarePlanStatus },
    activities: Array<{
      category: CarePlanActivityCategory;
      status: CarePlanActivityStatus;
      scheduledDate: Date;
    }>,
    referenceDate: Date,
  ): CarePlanProgressResponse {
    const todayKey = getIndiaDateKey(referenceDate);
    const weekStartKey = addDaysToDateKey(todayKey, -6);
    const monthStartKey = addDaysToDateKey(todayKey, -29);

    const mapped = activities.map((act) => ({
      ...act,
      scheduledDateKey: getIndiaDateKey(act.scheduledDate),
    }));

    const dailyItems = mapped.filter((a) => a.scheduledDateKey === todayKey);
    const weeklyItems = mapped.filter(
      (a) => a.scheduledDateKey >= weekStartKey && a.scheduledDateKey <= todayKey,
    );
    const monthlyItems = mapped.filter(
      (a) =>
        a.scheduledDateKey >= monthStartKey && a.scheduledDateKey <= todayKey,
    );

    const categoryMap = new Map<
      CarePlanActivityCategory,
      Array<{ status: CarePlanActivityStatus }>
    >();
    for (const item of mapped) {
      const list = categoryMap.get(item.category) ?? [];
      list.push({ status: item.status });
      categoryMap.set(item.category, list);
    }

    const byCategory: CategoryProgressItem[] = [...categoryMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, items]) => ({
        category,
        ...buildBucket(items),
      }));

    return {
      carePlanId: plan.id,
      title: plan.title,
      status: plan.status,
      timezone: 'Asia/Kolkata',
      asOfDate: todayKey,
      daily: {
        date: todayKey,
        ...buildBucket(dailyItems),
      },
      weekly: {
        startDate: weekStartKey,
        endDate: todayKey,
        ...buildBucket(weeklyItems),
      },
      monthly: {
        startDate: monthStartKey,
        endDate: todayKey,
        ...buildBucket(monthlyItems),
      },
      overall: buildBucket(mapped),
      streaks: computeStreaks(mapped, todayKey),
      byCategory,
    };
  }

  async getUserProgressSummary(
    userId: string,
    referenceDate: Date = new Date(),
  ) {
    const todayKey = getIndiaDateKey(referenceDate);
    const weekStartKey = addDaysToDateKey(todayKey, -6);
    const monthStartKey = addDaysToDateKey(todayKey, -29);

    const plans = await this.prisma.carePlan.findMany({
      where: { userId },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        title: true,
        status: true,
        activities: {
          select: {
            category: true,
            status: true,
            scheduledDate: true,
          },
        },
      },
    });

    const allActivities = plans.flatMap((plan) =>
      plan.activities.map((act) => ({
        ...act,
        scheduledDateKey: getIndiaDateKey(act.scheduledDate),
      })),
    );

    const dailyItems = allActivities.filter(
      (a) => a.scheduledDateKey === todayKey,
    );
    const weeklyItems = allActivities.filter(
      (a) => a.scheduledDateKey >= weekStartKey && a.scheduledDateKey <= todayKey,
    );
    const monthlyItems = allActivities.filter(
      (a) =>
        a.scheduledDateKey >= monthStartKey && a.scheduledDateKey <= todayKey,
    );

    const categoryMap = new Map<
      CarePlanActivityCategory,
      Array<{ status: CarePlanActivityStatus }>
    >();
    for (const item of allActivities) {
      const list = categoryMap.get(item.category) ?? [];
      list.push({ status: item.status });
      categoryMap.set(item.category, list);
    }

    return {
      timezone: 'Asia/Kolkata',
      asOfDate: todayKey,
      totalPlans: plans.length,
      activePlans: plans.filter((p) => p.status === CarePlanStatus.ACTIVE)
        .length,
      daily: {
        date: todayKey,
        ...buildBucket(dailyItems),
      },
      weekly: {
        startDate: weekStartKey,
        endDate: todayKey,
        ...buildBucket(weeklyItems),
      },
      monthly: {
        startDate: monthStartKey,
        endDate: todayKey,
        ...buildBucket(monthlyItems),
      },
      overall: buildBucket(allActivities),
      streaks: computeStreaks(allActivities, todayKey),
      byCategory: [...categoryMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([category, items]) => ({
          category,
          ...buildBucket(items),
        })),
      plans: plans.map((plan) => ({
        carePlanId: plan.id,
        title: plan.title,
        status: plan.status,
        ...buildBucket(plan.activities),
      })),
    };
  }

  async getAdminCarePlanAnalytics() {
    const [plans, activities] = await Promise.all([
      this.prisma.carePlan.findMany({
        select: {
          id: true,
          status: true,
          isAiGenerated: true,
        },
      }),
      this.prisma.carePlanActivity.findMany({
        select: {
          category: true,
          status: true,
        },
      }),
    ]);

    const categoryMap = new Map<
      CarePlanActivityCategory,
      Array<{ status: CarePlanActivityStatus }>
    >();
    for (const act of activities) {
      const list = categoryMap.get(act.category) ?? [];
      list.push({ status: act.status });
      categoryMap.set(act.category, list);
    }

    return {
      totalPlans: plans.length,
      activePlans: plans.filter((p) => p.status === CarePlanStatus.ACTIVE)
        .length,
      completedPlans: plans.filter((p) => p.status === CarePlanStatus.COMPLETED)
        .length,
      pausedPlans: plans.filter((p) => p.status === CarePlanStatus.PAUSED)
        .length,
      aiGeneratedPlans: plans.filter((p) => p.isAiGenerated).length,
      activities: buildBucket(activities),
      byCategory: [...categoryMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([category, items]) => ({
          category,
          ...buildBucket(items),
        })),
    };
  }
}
