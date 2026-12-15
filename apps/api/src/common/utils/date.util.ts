const DAY_MS = 86_400_000;

/**
 * Format a Date as a YYYY-MM-DD calendar key in the Asia/Kolkata timezone.
 */
export function getIndiaDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  const day = parts.find((part) => part.type === 'day')!.value;

  return `${year}-${month}-${day}`;
}

/**
 * Convert a YYYY-MM-DD calendar key to a UTC midnight Date for consistent DB storage/queries.
 */
export function dateKeyToUtcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

/**
 * Shift a YYYY-MM-DD calendar key by a number of days.
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = dateKeyToUtcDate(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Calculate the 1-based care-plan day number for a given calendar key.
 */
export function getCarePlanDay(startDate: Date, todayKey: string): number {
  const startKey = getIndiaDateKey(startDate);
  const start = dateKeyToUtcDate(startKey).getTime();
  const today = dateKeyToUtcDate(todayKey).getTime();

  return Math.floor((today - start) / DAY_MS) + 1;
}

/**
 * Compute the YYYY-MM-DD scheduled date for a task's 1-based dayNumber.
 */
export function getScheduledDateKey(
  startDate: Date,
  dayNumber: number,
): string {
  return addDaysToDateKey(getIndiaDateKey(startDate), dayNumber - 1);
}
