import { RoutineRecurrence } from '@prisma/client';
import { getCarePlanDay, getIndiaDateKey } from './date.util';

export interface SchedulableTask {
  dayNumber: number;
  endDay?: number | null;
  recurrence: RoutineRecurrence;
  createdAt?: Date;
}

export interface SchedulablePlan {
  startDate: Date;
  endDate: Date | null;
  durationDays: number;
}

/**
 * Determine whether a routine task is due on a given 1-based care plan day.
 */
export function isTaskDueOnDay(
  task: SchedulableTask,
  planDay: number,
  planDurationDays: number,
): boolean {
  if (planDay < 1 || planDay > planDurationDays) return false;

  const startDay = task.dayNumber;
  if (planDay < startDay) return false;

  const effectiveEndDay =
    task.endDay != null
      ? Math.min(task.endDay, planDurationDays)
      : planDurationDays;

  if (planDay > effectiveEndDay) return false;

  if (task.recurrence === RoutineRecurrence.ONCE) {
    return planDay === startDay;
  }

  if (task.recurrence === RoutineRecurrence.WEEKLY) {
    return (planDay - startDay) % 7 === 0;
  }

  return true;
}

/**
 * Determine whether a routine task belonging to a care plan is due on the given YYYY-MM-DD India date key.
 * Tasks are never counted as due before their own creation date.
 */
export function isTaskDueOnDateKey(
  task: SchedulableTask,
  plan: SchedulablePlan,
  dateKey: string,
): boolean {
  if (plan.endDate && dateKey > getIndiaDateKey(plan.endDate)) {
    return false;
  }

  if (task.createdAt && dateKey < getIndiaDateKey(task.createdAt)) {
    return false;
  }

  const planDay = getCarePlanDay(plan.startDate, dateKey);
  return isTaskDueOnDay(task, planDay, plan.durationDays);
}
