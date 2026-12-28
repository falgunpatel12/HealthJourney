import { RoutineRecurrence } from '@prisma/client';
import { isTaskDueOnDay } from './routine-schedule.util';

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
