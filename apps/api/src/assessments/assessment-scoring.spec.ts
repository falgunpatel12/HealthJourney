import { AssessmentSeverity } from '@prisma/client';
import { scoreAssessment } from './assessment-scoring';

describe('scoreAssessment', () => {
  it('scores high-risk profile and recommends 45-day intensive plan', () => {
    const result = scoreAssessment({
      sleepHours: 4.5,
      stressLevel: 'high',
      hairFallStage: 'severe',
      dietQuality: 'poor',
      scalpCondition: 'dandruff',
    });

    expect(result.score).toBe(100);
    expect(result.severity).toBe(AssessmentSeverity.HIGH);
    expect(result.rootCauses).toEqual(
      expect.arrayContaining([
        'Sleep Deficit',
        'Elevated Stress',
        'Advanced Hair Fall Stage',
        'Nutritional Gap',
        'Scalp Dandruff & Buildup',
      ]),
    );
    expect(result.recommendedPlan.durationDays).toBe(45);
    expect(result.recommendedPlan.suggestedTasks.length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('scores low-risk profile and recommends 21-day preventive plan', () => {
    const result = scoreAssessment({
      sleepHours: 8,
      stressLevel: 'low',
      hairFallStage: 'mild',
      dietQuality: 'balanced',
      scalpCondition: 'normal',
    });

    expect(result.score).toBe(6);
    expect(result.severity).toBe(AssessmentSeverity.LOW);
    expect(result.rootCauses).toEqual([]);
    expect(result.recommendedPlan.durationDays).toBe(21);
  });
});
