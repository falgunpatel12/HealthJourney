
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDaysToDateKey,
  dateKeyToUtcDate,
  getIndiaDateKey,
  getScheduledDateKey,
} from '../common/utils/date.util';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  async getCustomerAdherence(userId: string) {
    const todayKey = getIndiaDateKey();

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        dayNumber: { gte: 1 },
        carePlan: {
          userId,
          status: 'ACTIVE',
        },
      },
      include: {
        carePlan: {
          select: {
            startDate: true,
            endDate: true,
            durationDays: true,
          },
        },
        completions: {
          where: {
            userId,
            completedDate: {
              gte: dateKeyToUtcDate(todayKey),
              lt: dateKeyToUtcDate(addDaysToDateKey(todayKey, 1)),
            },
          },
        },
      },
    });

    const todayTasks = tasks.filter((task) => {
      const scheduledDate = getScheduledDateKey(
        task.carePlan.startDate,
        task.dayNumber,
      );

      return (
        scheduledDate === todayKey &&
        task.dayNumber <= task.carePlan.durationDays &&
        (!task.carePlan.endDate ||
          todayKey <= getIndiaDateKey(task.carePlan.endDate))
      );
    });

    const totalTasks = todayTasks.length;

    const completedTasks = todayTasks.filter((task) =>
      task.completions.some((completion) => completion.isCompleted),
    ).length;

    const pendingTasks = totalTasks - completedTasks;

    const adherenceRate =
      totalTasks === 0
        ? 0
        : Math.round((completedTasks / totalTasks) * 100);

    return {
      totalTasks,
      completedTasks,
      pendingTasks,
      adherenceRate,
    };
  }

  async getWeeklyAdherence(userId: string) {
    const todayKey = getIndiaDateKey();
    const weekStartKey = addDaysToDateKey(todayKey, -6);

    const weekStart = dateKeyToUtcDate(weekStartKey);
    const tomorrow = dateKeyToUtcDate(addDaysToDateKey(todayKey, 1));

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: {
          userId,
          status: 'ACTIVE',
        },
      },
      include: {
        carePlan: {
          select: {
            startDate: true,
            endDate: true,
            durationDays: true,
          },
        },
        completions: {
          where: {
            userId,
            completedDate: {
              gte: weekStart,
              lt: tomorrow,
            },
          },
        },
      },
    });

    const dailyProgress = Array.from({ length: 7 }, (_, index) => {
      const date = addDaysToDateKey(weekStartKey, index);

      return {
        date,
        totalTasks: 0,
        completedTasks: 0,
        pendingTasks: 0,
        adherenceRate: 0,
      };
    });

    const dailyMap = new Map(
      dailyProgress.map((day) => [day.date, day]),
    );

    for (const task of tasks) {
      const scheduledDate = getScheduledDateKey(
        task.carePlan.startDate,
        task.dayNumber,
      );

      if (
        task.dayNumber > task.carePlan.durationDays ||
        scheduledDate < weekStartKey ||
        scheduledDate > todayKey ||
        (task.carePlan.endDate &&
          scheduledDate > getIndiaDateKey(task.carePlan.endDate))
      ) {
        continue;
      }

      const day = dailyMap.get(scheduledDate);
      if (!day) continue;

      day.totalTasks += 1;

      const completed = task.completions.some(
        (completion) =>
          completion.isCompleted &&
          completion.completedDate.toISOString().slice(0, 10) ===
            scheduledDate,
      );

      if (completed) {
        day.completedTasks += 1;
      }
    }

    for (const day of dailyProgress) {
      day.pendingTasks = day.totalTasks - day.completedTasks;
      day.adherenceRate =
        day.totalTasks === 0
          ? 0
          : Math.round(
              (day.completedTasks / day.totalTasks) * 100,
            );
    }

    const totalTasks = dailyProgress.reduce(
      (sum, day) => sum + day.totalTasks,
      0,
    );

    const completedTasks = dailyProgress.reduce(
      (sum, day) => sum + day.completedTasks,
      0,
    );

    const pendingTasks = totalTasks - completedTasks;

    const adherenceRate =
      totalTasks === 0
        ? 0
        : Math.round((completedTasks / totalTasks) * 100);

    return {
      period: 'LAST_7_DAYS',
      startDate: weekStartKey,
      endDate: todayKey,
      totalTasks,
      completedTasks,
      pendingTasks,
      adherenceRate,
      today: dailyMap.get(todayKey)!,
      dailyProgress,
    };
  }

  async getAdminDashboard() {
    const [
      totalCustomers,
      activeCarePlans,
      submittedAssessments,
      routineTasks,
    ] = await Promise.all([
      this.prisma.user.count({
        where: { role: 'CUSTOMER' },
      }),

      this.prisma.carePlan.count({
        where: { status: 'ACTIVE' },
      }),

      this.prisma.assessment.count({
        where: { status: 'SUBMITTED' },
      }),

      this.prisma.routineTask.findMany({
        where: {
          isActive: true,
          carePlan: {
            status: 'ACTIVE',
          },
        },
        select: {
          id: true,
          completions: {
            where: { isCompleted: true },
            select: { id: true },
            take: 1,
          },
        },
      }),
    ]);

    const activeRoutineTasks = routineTasks.length;

    const completedRoutineTasks = routineTasks.filter(
      (task) => task.completions.length > 0,
    ).length;

    const routineCompletionRate =
      activeRoutineTasks === 0
        ? 0
        : Math.round(
            (completedRoutineTasks / activeRoutineTasks) * 100,
          );

    return {
      totalCustomers,
      activeCarePlans,
      submittedAssessments,
      activeRoutineTasks,
      completedRoutineTasks,
      routineCompletionRate,
    };
  }
}
