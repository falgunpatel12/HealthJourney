export interface WellnessArticle {
  id: string;
  source: string;
  title: string;
  topic: string;
  content: string;
}

/**
 * Original curated wellness knowledge articles approved for the Care Coach assistant.
 * Stored as structured content so retrieval works reliably in every environment.
 */
export const WELLNESS_ARTICLES: WellnessArticle[] = [
  {
    id: 'sleep-recovery',
    source: 'sleep-and-recovery.md',
    title: 'How Consistent Sleep Supports Daily Recovery',
    topic: 'sleep',
    content:
      'Consistent sleep of 7 to 8 hours per night supports cellular repair, stress hormone balance, and healthy hair growth cycles. Going to bed and waking up at roughly the same time each day strengthens your circadian rhythm. Dimming bright screens 30 to 45 minutes before bed and keeping the bedroom cool can make falling asleep easier.',
  },
  {
    id: 'stress-management',
    source: 'stress-and-shedding.md',
    title: 'Managing Everyday Stress and Shedding Triggers',
    topic: 'stress',
    content:
      'Prolonged emotional or physical stress can push more hair follicles into a temporary resting phase, causing noticeable shedding weeks or months later. Short daily decompression habits such as 10 minutes of box breathing, brisk walking, light stretching, or screen-free breaks can help regulate everyday stress over time.',
  },
  {
    id: 'nutrition-basics',
    source: 'nutrition-for-hair-wellness.md',
    title: 'Balanced Nutrition Foundations for Hair Wellness',
    topic: 'nutrition',
    content:
      'Hair follicles are metabolically active and respond to steady nutrition. Prioritizing adequate protein at each meal, iron-rich foods (such as lentils, spinach, and beans), leafy greens, nuts, seeds, and consistent hydration helps support general hair and scalp wellness. Avoid extreme crash diets, which can contribute to temporary shedding.',
  },
  {
    id: 'scalp-hygiene',
    source: 'gentle-scalp-care.md',
    title: 'Gentle Scalp Cleansing and Wash Habits',
    topic: 'scalp',
    content:
      'A clean, calm scalp creates a healthier environment for hair. Wash with lukewarm rather than very hot water, gently massage the scalp with your fingertips instead of scratching with nails, and rinse thoroughly to avoid product buildup. Frequency depends on scalp type: oily scalps often prefer more frequent gentle washing, while dry scalps may do well with milder cleansing.',
  },
  {
    id: 'dandruff-flaking',
    source: 'flaking-and-buildup.md',
    title: 'Handling Mild Scalp Flaking and Buildup',
    topic: 'scalp',
    content:
      'Mild flaking or buildup can come from excess oil, dry skin, or leftover styling products. Avoid heavy occlusive oils left overnight on flaky scalps, keep pillowcases clean, and focus cleansing on the scalp rather than aggressively scrubbing hair lengths. Persistent, painful, or red scaling should be evaluated by a dermatologist.',
  },
  {
    id: 'routine-consistency',
    source: 'building-routine-consistency.md',
    title: 'Why Small Daily Habits Beat Occasional Intensity',
    topic: 'consistency',
    content:
      'Hair and lifestyle routines show gradual changes over weeks and months rather than days. Pairing a morning or evening task with an existing habit—such as drinking water right after brushing your teeth—makes consistency easier. Missing a single day does not erase progress; simply resume the next scheduled task.',
  },
  {
    id: 'common-myths',
    source: 'hair-care-myths.md',
    title: 'Common Hair Wellness Myths Clarified',
    topic: 'myths',
    content:
      'Trimming hair ends removes split ends and improves appearance, though it does not change follicle growth speed inside the scalp. Oiling hair can condition the hair shaft, but leaving heavy oil on an oily or flaky scalp for long periods may worsen buildup. Gentle daily handling and low heat styling generally reduce avoidable breakage.',
  },
  {
    id: 'when-to-see-doctor',
    source: 'when-to-consult-professional.md',
    title: 'When to Consult a Healthcare Professional',
    topic: 'safety',
    content:
      'General wellness routines are supportive and are not a substitute for medical care. Consult a qualified doctor or dermatologist if you experience sudden patchy or severe hair loss, scalp pain, burning, swelling, bleeding, oozing, fever, signs of infection, or hair changes occurring alongside pregnancy or new medications.',
  },
];
