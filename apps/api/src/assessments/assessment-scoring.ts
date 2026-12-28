import { AssessmentSeverity, RoutineRecurrence, TimeOfDay } from '@prisma/client';

export interface AssessmentAnswersInput {
  sleepHours: number;
  stressLevel: 'low' | 'moderate' | 'high';
  hairFallStage: 'mild' | 'moderate' | 'severe';
  dietQuality: 'balanced' | 'irregular' | 'poor';
  scalpCondition?: 'normal' | 'dry' | 'oily' | 'dandruff';
  notes?: string;
}

export interface SuggestedRoutineTask {
  title: string;
  description: string;
  dayNumber: number;
  endDay?: number;
  recurrence: RoutineRecurrence;
  timeOfDay: TimeOfDay;
}

export interface RecommendedPlanTemplate {
  title: string;
  durationDays: number;
  rationale: string;
  suggestedTasks: SuggestedRoutineTask[];
}

export interface AssessmentScoreResult {
  score: number;
  severity: AssessmentSeverity;
  rootCauses: string[];
  recommendedPlan: RecommendedPlanTemplate;
}

/**
 * Score lifestyle & hair-fall assessment responses and recommend a tailored care plan template.
 */
export function scoreAssessment(
  answers: AssessmentAnswersInput,
): AssessmentScoreResult {
  let score = 0;
  const rootCauses: string[] = [];
  const suggestedTasks: SuggestedRoutineTask[] = [];

  if (answers.sleepHours < 5.5) {
    score += 25;
    rootCauses.push('Sleep Deficit');
  } else if (answers.sleepHours < 6.5) {
    score += 15;
    rootCauses.push('Suboptimal Sleep');
  } else if (answers.sleepHours < 7.5) {
    score += 6;
  }

  if (answers.stressLevel === 'high') {
    score += 25;
    rootCauses.push('Elevated Stress');
  } else if (answers.stressLevel === 'moderate') {
    score += 14;
    rootCauses.push('Moderate Stress');
  }

  if (answers.hairFallStage === 'severe') {
    score += 30;
    rootCauses.push('Advanced Hair Fall Stage');
  } else if (answers.hairFallStage === 'moderate') {
    score += 18;
    rootCauses.push('Progressive Hair Thinning');
  } else {
    score += 6;
  }

  if (answers.dietQuality === 'poor') {
    score += 15;
    rootCauses.push('Nutritional Gap');
  } else if (answers.dietQuality === 'irregular') {
    score += 9;
    rootCauses.push('Irregular Nutrition');
  }

  if (answers.scalpCondition === 'dandruff') {
    score += 5;
    rootCauses.push('Scalp Dandruff & Buildup');
  } else if (
    answers.scalpCondition === 'dry' ||
    answers.scalpCondition === 'oily'
  ) {
    score += 3;
    rootCauses.push('Scalp Sebum Imbalance');
  }

  const clampedScore = Math.min(100, Math.max(0, score));
  const severity: AssessmentSeverity =
    clampedScore >= 60
      ? AssessmentSeverity.HIGH
      : clampedScore >= 30
        ? AssessmentSeverity.MODERATE
        : AssessmentSeverity.LOW;

  if (
    answers.dietQuality !== 'balanced' ||
    answers.hairFallStage !== 'mild'
  ) {
    suggestedTasks.push({
      title: 'Morning Protein & Micronutrient Mix',
      description:
        'Take a protein-rich breakfast with iron and biotin-supporting foods.',
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      timeOfDay: TimeOfDay.MORNING,
    });
  } else {
    suggestedTasks.push({
      title: 'Morning Hydration & Scalp Check',
      description: 'Drink 500ml water and complete morning routine check-in.',
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      timeOfDay: TimeOfDay.MORNING,
    });
  }

  if (answers.stressLevel !== 'low') {
    suggestedTasks.push({
      title: 'Afternoon Stress Reset Breathwork',
      description: '10 minutes of box breathing or a screen-free walk.',
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      timeOfDay: TimeOfDay.AFTERNOON,
    });
  }

  if (
    answers.sleepHours < 7 ||
    answers.scalpCondition === 'dandruff' ||
    answers.scalpCondition === 'dry'
  ) {
    suggestedTasks.push({
      title: 'Evening Scalp Care & Sleep Wind-Down',
      description:
        'Apply evening scalp serum and disconnect screens 45 minutes before bed.',
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      timeOfDay: TimeOfDay.EVENING,
    });
  }

  const primaryDrivers =
    rootCauses.length > 0 ? rootCauses.join(', ') : 'Preventive Maintenance';

  if (severity === AssessmentSeverity.HIGH) {
    return {
      score: clampedScore,
      severity,
      rootCauses,
      recommendedPlan: {
        title: '45-Day Intensive Root-Cause Hair & Stress Recovery',
        durationDays: 45,
        rationale: `High-priority plan targeting ${primaryDrivers}.`,
        suggestedTasks,
      },
    };
  }

  if (severity === AssessmentSeverity.MODERATE) {
    return {
      score: clampedScore,
      severity,
      rootCauses,
      recommendedPlan: {
        title: '30-Day Nutritional & Scalp Balance Program',
        durationDays: 30,
        rationale: `Structured 30-day plan addressing ${primaryDrivers}.`,
        suggestedTasks,
      },
    };
  }

  return {
    score: clampedScore,
    severity,
    rootCauses,
    recommendedPlan: {
      title: '21-Day Preventive Hair & Lifestyle Care',
      durationDays: 21,
      rationale: `Maintenance routine focused on ${primaryDrivers}.`,
      suggestedTasks,
    },
  };
}
