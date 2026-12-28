export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING';
export type RoutineRecurrence = 'ONCE' | 'DAILY' | 'WEEKLY';

export interface RoutineTaskItem {
  id: string;
  carePlanId: string;
  title: string;
  description: string | null;
  dayNumber: number;
  endDay?: number | null;
  recurrence?: RoutineRecurrence;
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

export interface BrandItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface AssessmentInput {
  brandId: string;
  answers: {
    sleepHours: number;
    stressLevel: 'low' | 'moderate' | 'high';
    hairFallStage: 'mild' | 'moderate' | 'severe';
    dietQuality: 'balanced' | 'irregular' | 'poor';
    scalpCondition?: 'normal' | 'dry' | 'oily' | 'dandruff';
    notes?: string;
  };
}

export interface AssessmentResult {
  id: string;
  score: number;
  severity: 'LOW' | 'MODERATE' | 'HIGH';
  rootCauses?: string[] | null;
  explanation?: string | null;
  recommendedPlan?: {
    title: string;
    durationDays: number;
    rationale: string;
  } | null;
  brand?: {
    name: string;
    slug: string;
  };
}

export interface AssistantAskResponse {
  answer: string;
  sources: { title: string; source: string }[];
  disclaimer: string;
  outcome: 'ANSWERED' | 'RED_FLAG' | 'NO_RELEVANT_SOURCES' | 'PROVIDER_FALLBACK';
}
