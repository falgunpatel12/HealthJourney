import { RoutineRecurrence } from '@prisma/client';
import {
  dateKeyToUtcDate,
} from './date.util';
import { isTaskDueOnDateKey, isTaskDueOnDay } from './routine-schedule.util';

describe('isTaskDueOnDay', () => {
  it('ONCE task is due only on its exact start day', () => {
    const task = { dayNumber: 3, recurrence: RoutineRecurrence.ONCE };
    expect(isTaskDueOnDay(task, 2, 30)).toBe(false);
    expect(isTaskDueOnDay(task, 3, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 4, 30)).toBe(false);
  });

  it('DAILY task stays due from start day through endDay or durationDays', () => {
    const task = {
      dayNumber: 1,
      endDay: 10,
      recurrence: RoutineRecurrence.DAILY,
    };
    expect(isTaskDueOnDay(task, 1, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 5, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 10, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 11, 30)).toBe(false);
  });

  it('WEEKLY task fires every 7 days starting at dayNumber', () => {
    const task = { dayNumber: 1, recurrence: RoutineRecurrence.WEEKLY };
    expect(isTaskDueOnDay(task, 1, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 2, 30)).toBe(false);
    expect(isTaskDueOnDay(task, 8, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 15, 30)).toBe(true);
    expect(isTaskDueOnDay(task, 31, 30)).toBe(false);
  });
});

describe('isTaskDueOnDateKey', () => {
  it('does not count a task as due before its createdAt date', () => {
    const plan = {
      startDate: dateKeyToUtcDate('2026-12-20'),
      endDate: dateKeyToUtcDate('2027-01-19'),
      durationDays: 30,
    };
    const task = {
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      createdAt: new Date('2026-12-25T10:00:00.000Z'),
    };

    expect(isTaskDueOnDateKey(task, plan, '2026-12-24')).toBe(false);
    expect(isTaskDueOnDateKey(task, plan, '2026-12-25')).toBe(true);
    expect(isTaskDueOnDateKey(task, plan, '2026-12-26')).toBe(true);
  });
});
