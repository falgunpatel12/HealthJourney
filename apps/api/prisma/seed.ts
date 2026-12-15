import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes, scrypt as scryptCallback } from 'crypto';
import { promisify } from 'util';

const prisma = new PrismaClient();
const scrypt = promisify(scryptCallback);

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

async function main() {
  const adminEmail =
    process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() ||
    'admin@healthjourney.com';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';

  const customerEmail =
    process.env.SEED_CUSTOMER_EMAIL?.trim().toLowerCase() ||
    'customer@healthjourney.com';
  const customerPassword =
    process.env.SEED_CUSTOMER_PASSWORD || 'Customer@12345';

  const [adminPasswordHash, customerPasswordHash] = await Promise.all([
    hashPassword(adminPassword),
    hashPassword(customerPassword),
  ]);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      role: 'ADMIN',
      ...(process.env.SEED_ADMIN_PASSWORD
        ? { password: adminPasswordHash }
        : {}),
    },
    create: {
      name: 'Platform Admin',
      email: adminEmail,
      password: adminPasswordHash,
      role: 'ADMIN',
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: customerEmail },
    update: {
      ...(process.env.SEED_CUSTOMER_PASSWORD
        ? { password: customerPasswordHash }
        : {}),
    },
    create: {
      name: 'Aarav Sharma',
      email: customerEmail,
      password: customerPasswordHash,
      role: 'CUSTOMER',
    },
  });

  const brand = await prisma.brand.upsert({
    where: { slug: 'vitality-care' },
    update: {},
    create: {
      name: 'Vitality Care',
      slug: 'vitality-care',
      description: 'Personalized hair, sleep, and daily wellness programs.',
      isActive: true,
    },
  });

  const existingAssessment = await prisma.assessment.findFirst({
    where: { userId: customer.id, brandId: brand.id },
  });

  const assessmentAnswers = {
    sleepHours: 6,
    stressLevel: 'moderate' as const,
    hairFallStage: 'moderate' as const,
    dietQuality: 'irregular' as const,
    scalpCondition: 'dandruff' as const,
    notes: 'Noticeable thinning near crown and irregular sleep schedule.',
  };

  if (!existingAssessment) {
    await prisma.assessment.create({
      data: {
        userId: customer.id,
        brandId: brand.id,
        status: 'SUBMITTED',
        answers: assessmentAnswers,
        score: 47,
        severity: 'MODERATE',
        rootCauses: [
          'Suboptimal Sleep',
          'Moderate Stress',
          'Progressive Hair Thinning',
          'Irregular Nutrition',
          'Scalp Dandruff & Buildup',
        ],
        recommendedPlan: {
          title: '30-Day Nutritional & Scalp Balance Program',
          durationDays: 30,
          rationale:
            'Structured 30-day plan addressing Suboptimal Sleep, Moderate Stress, Progressive Hair Thinning, Irregular Nutrition, Scalp Dandruff & Buildup.',
          suggestedTasks: [
            {
              title: 'Morning Protein & Micronutrient Mix',
              description:
                'Take a protein-rich breakfast with iron and biotin-supporting foods.',
              dayNumber: 1,
              timeOfDay: 'MORNING',
            },
            {
              title: 'Afternoon Stress Reset Breathwork',
              description: '10 minutes of box breathing or a screen-free walk.',
              dayNumber: 1,
              timeOfDay: 'AFTERNOON',
            },
            {
              title: 'Evening Scalp Care & Sleep Wind-Down',
              description:
                'Apply evening scalp serum and disconnect screens 45 minutes before bed.',
              dayNumber: 1,
              timeOfDay: 'EVENING',
            },
          ],
        },
      },
    });
  }

  let carePlan = await prisma.carePlan.findFirst({
    where: { userId: customer.id, brandId: brand.id },
  });

  if (!carePlan) {
    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + 30);

    carePlan = await prisma.carePlan.create({
      data: {
        userId: customer.id,
        brandId: brand.id,
        title: '30-Day Daily Wellness Reset',
        description:
          'Morning hydration, afternoon posture break, and evening wind-down.',
        durationDays: 30,
        status: 'ACTIVE',
        startDate,
        endDate,
      },
    });

    await prisma.routineTask.createMany({
      data: [
        {
          carePlanId: carePlan.id,
          title: 'Morning Hydration & Supplement',
          description: 'Drink 500ml water within 15 minutes of waking.',
          dayNumber: 1,
          timeOfDay: 'MORNING',
        },
        {
          carePlanId: carePlan.id,
          title: 'Afternoon Mobility Break',
          description: '10 minutes of stretching away from screens.',
          dayNumber: 1,
          timeOfDay: 'AFTERNOON',
        },
        {
          carePlanId: carePlan.id,
          title: 'Evening Digital Sunset',
          description: 'Put away bright screens 30 minutes before sleep.',
          dayNumber: 1,
          timeOfDay: 'EVENING',
        },
      ],
    });
  }

  console.log(
    `Seed complete: admin=${admin.email}, customer=${customer.email}, brand=${brand.slug}`,
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
