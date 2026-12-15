export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING';

export interface RoutineTaskItem {
  id: string;
  carePlanId: string;
  title: string;
  description: string | null;
  dayNumber: number;
  timeOfDay: TimeOfDay;
  carePlan: {
    title: string;
    durationDays: number;
    brand: {
      name: string;
    };
  };
  completions: {
    isCompleted: boolean;
    completedDate: string;
  }[];
}

export interface AdherenceSummary {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
}

export interface DailyProgressItem extends AdherenceSummary {
  date: string;
}

export interface WeeklyAdherenceResponse {
  period: string;
  startDate: string;
  endDate: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
  today: DailyProgressItem;
  dailyProgress: DailyProgressItem[];
}
