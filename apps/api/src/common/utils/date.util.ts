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

/**
 * Format a Date into YYYY-MM-DD and minutes-since-midnight in any valid IANA timezone.
 */
export function getZonedDateTimeParts(
  date: Date = new Date(),
  timeZone = 'Asia/Kolkata',
): { dateKey: string; minutesOfDay: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  const day = parts.find((part) => part.type === 'day')!.value;
  const rawHour = Number(parts.find((part) => part.type === 'hour')!.value);
  const minute = Number(parts.find((part) => part.type === 'minute')!.value);
  const hour = rawHour === 24 ? 0 : rawHour;

  return {
    dateKey: `${year}-${month}-${day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

export function parseTimeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isWithinQuietHours(
  minutesOfDay: number,
  quietHoursStart?: string | null,
  quietHoursEnd?: string | null,
): boolean {
  if (!quietHoursStart || !quietHoursEnd) return false;
  const start = parseTimeToMinutes(quietHoursStart);
  const end = parseTimeToMinutes(quietHoursEnd);
  if (start === null || end === null || start === end) return false;

  if (start < end) {
    return minutesOfDay >= start && minutesOfDay < end;
  }
  // Overnight quiet hours (e.g. 22:00 -> 07:00)
  return minutesOfDay >= start || minutesOfDay < end;
}

const BUCKET_MINUTES: Record<string, number> = {
  MORNING: 8 * 60,
  AFTERNOON: 13 * 60,
  EVENING: 19 * 60,
};

export function resolveScheduledMinutes(scheduledTime?: string | null): number {
  if (!scheduledTime) return 9 * 60;
  const trimmed = scheduledTime.trim().toUpperCase();
  if (trimmed in BUCKET_MINUTES) return BUCKET_MINUTES[trimmed];
  return parseTimeToMinutes(trimmed) ?? 9 * 60;
}

