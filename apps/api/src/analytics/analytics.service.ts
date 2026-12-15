
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  async getCustomerAdherence(userId: string) {
    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: { userId },
      },
      include: {
        completions: {
          where: { userId },
        },
      },
    });

    const totalTasks = tasks.length;

    const completedTasks = tasks.filter((task) =>
      task.completions.some(
        (completion) => completion.isCompleted,
      ),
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
    // Use UTC calendar dates consistently with routine completion records.
    const today = new Date();
    const todayStart = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate(),
      ),
    );

    const weekStart = new Date(todayStart);
    weekStart.setUTCDate(weekStart.getUTCDate() - 6);

    const dateKey = (date: Date) =>
      date.toISOString().slice(0, 10);

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: { userId },
      },
      include: {
        carePlan: {
          select: {
            startDate: true,
          },
        },
        completions: {
          where: {
            userId,
            completedDate: {
              gte: weekStart,
              lt: new Date(todayStart.getTime() + 86400000),
            },
          },
        },
      },
    });

    const dailyProgress = Array.from(
      { length: 7 },
      (_, index) => {
        const date = new Date(weekStart);
        date.setUTCDate(date.getUTCDate() + index);

        return {
          date: dateKey(date),
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        };
      },
    );

    const dailyMap = new Map(
      dailyProgress.map((day) => [day.date, day]),
    );

    for (const task of tasks) {
      // A task's dayNumber determines its scheduled date
      // relative to the care plan's start date.
      const scheduledDate = new Date(task.carePlan.startDate);
      scheduledDate.setUTCHours(0, 0, 0, 0);
      scheduledDate.setUTCDate(
        scheduledDate.getUTCDate() + task.dayNumber - 1,
      );

      const key = dateKey(scheduledDate);
      const day = dailyMap.get(key);

      if (!day) continue;

      day.totalTasks += 1;

      const completed = task.completions.some(
        (completion) =>
          completion.isCompleted &&
          dateKey(completion.completedDate) === key,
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

    const todayProgress = dailyMap.get(dateKey(todayStart))!;

    return {
      period: 'LAST_7_DAYS',
      startDate: dateKey(weekStart),
      endDate: dateKey(todayStart),
      totalTasks,
      completedTasks,
      pendingTasks,
      adherenceRate,
      today: todayProgress,
      dailyProgress,
    };
  }
async getAdminDashboard() {
  const [
    totalCustomers,
    activeCarePlans,
    submittedAssessments,
    activeRoutineTasks,
    completedRoutineTasks,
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

    this.prisma.routineTask.count({
      where: { isActive: true },
    }),

    this.prisma.routineCompletion.count({
      where: {
        isCompleted: true,
        routineTask: {
          isActive: true,
        },
      },
    }),
  ]);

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
