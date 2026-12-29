import { Injectable } from '@nestjs/common';
import { CarePlanStatus, RoutineRecurrence } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDaysToDateKey,
  dateKeyToUtcDate,
  getIndiaDateKey,
} from '../common/utils/date.util';
import { isTaskDueOnDateKey } from '../common/utils/routine-schedule.util';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  private async expireOverduePlans() {
    await this.prisma.carePlan.updateMany({
      where: {
        status: CarePlanStatus.ACTIVE,
        endDate: { lt: new Date() },
      },
      data: { status: CarePlanStatus.COMPLETED },
    });
  }

  private shouldCountTaskOnDateKey(
    task: {
      isActive?: boolean;
      updatedAt?: Date;
      dayNumber: number;
      endDay?: number | null;
      recurrence: RoutineRecurrence;
      createdAt?: Date;
    },
    carePlan: { startDate: Date; endDate: Date | null; durationDays: number },
    dateKey: string,
    isCompleted: boolean,
  ): boolean {
    if (!isTaskDueOnDateKey(task, carePlan, dateKey)) {
      return false;
    }

    if (task.isActive === false && !isCompleted) {
      if (!task.updatedAt || dateKey >= getIndiaDateKey(task.updatedAt)) {
        return false;
      }
    }

    return true;
  }

  async getCustomerAdherence(userId: string) {
    await this.expireOverduePlans();

    const todayKey = getIndiaDateKey();

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        dayNumber: { gte: 1 },
        carePlan: {
          userId,
          status: { in: [CarePlanStatus.ACTIVE, CarePlanStatus.COMPLETED] },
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

    const todayTasks = tasks.filter((task) =>
      isTaskDueOnDateKey(task, task.carePlan, todayKey),
    );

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
    await this.expireOverduePlans();

    const todayKey = getIndiaDateKey();
    const weekStartKey = addDaysToDateKey(todayKey, -6);

    const weekStart = dateKeyToUtcDate(weekStartKey);
    const tomorrow = dateKeyToUtcDate(addDaysToDateKey(todayKey, 1));

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        carePlan: {
          userId,
          status: { in: [CarePlanStatus.ACTIVE, CarePlanStatus.COMPLETED] },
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

    for (const day of dailyProgress) {
      for (const task of tasks) {
        const completed = task.completions.some(
          (completion) =>
            completion.isCompleted &&
            completion.completedDate.toISOString().slice(0, 10) === day.date,
        );

        if (
          !this.shouldCountTaskOnDateKey(
            task,
            task.carePlan,
            day.date,
            completed,
          )
        ) {
          continue;
        }

        day.totalTasks += 1;

        if (completed) {
          day.completedTasks += 1;
        }
      }

      day.pendingTasks = day.totalTasks - day.completedTasks;
      day.adherenceRate =
        day.totalTasks === 0
          ? 0
          : Math.round((day.completedTasks / day.totalTasks) * 100);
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

    const todayEntry = dailyProgress[dailyProgress.length - 1];

    return {
      period: 'LAST_7_DAYS',
      startDate: weekStartKey,
      endDate: todayKey,
      totalTasks,
      completedTasks,
      pendingTasks,
      adherenceRate,
      today: todayEntry,
      dailyProgress,
    };
  }

  /**
   * Compute platform metrics using 7-day completed / due adherence across active plans.
   */
  async getAdminDashboard() {
    await this.expireOverduePlans();

    const todayKey = getIndiaDateKey();
    const weekStartKey = addDaysToDateKey(todayKey, -6);
    const weekStart = dateKeyToUtcDate(weekStartKey);
    const tomorrow = dateKeyToUtcDate(addDaysToDateKey(todayKey, 1));
    const dateKeys = Array.from({ length: 7 }, (_, index) =>
      addDaysToDateKey(weekStartKey, index),
    );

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
          carePlan: {
            status: { in: [CarePlanStatus.ACTIVE, CarePlanStatus.COMPLETED] },
          },
        },
        select: {
          dayNumber: true,
          endDay: true,
          recurrence: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          carePlan: {
            select: {
              startDate: true,
              endDate: true,
              durationDays: true,
            },
          },
          completions: {
            where: {
              isCompleted: true,
              completedDate: {
                gte: weekStart,
                lt: tomorrow,
              },
            },
            select: {
              completedDate: true,
            },
          },
        },
      }),
    ]);

    const activeRoutineTasks = routineTasks.filter(
      (task) => task.isActive !== false,
    ).length;
    let dueRoutineTasks = 0;
    let completedRoutineTasks = 0;

    for (const task of routineTasks) {
      const completedDateKeys = new Set(
        task.completions.map((c) => c.completedDate.toISOString().slice(0, 10)),
      );

      for (const dateKey of dateKeys) {
        const isCompleted = completedDateKeys.has(dateKey);
        if (
          this.shouldCountTaskOnDateKey(
            task,
            task.carePlan,
            dateKey,
            isCompleted,
          )
        ) {
          dueRoutineTasks += 1;
          if (isCompleted) {
            completedRoutineTasks += 1;
          }
        }
      }
    }

    const routineCompletionRate =
      dueRoutineTasks === 0
        ? 0
        : Math.round((completedRoutineTasks / dueRoutineTasks) * 100);

    return {
      totalCustomers,
      activeCarePlans,
      submittedAssessments,
      activeRoutineTasks,
      dueRoutineTasks,
      completedRoutineTasks,
      routineCompletionRate,
      period: 'LAST_7_DAYS',
    };
  }
}
