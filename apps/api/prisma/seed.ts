
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes, scrypt as scryptCallback } from 'crypto';
import { promisify } from 'util';
import { syncCuratedWellnessArticles } from '../src/assistant/knowledge/wellness-knowledge-sync';

const prisma = new PrismaClient();
const scrypt = promisify(scryptCallback);

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

async function main() {
  // Demo seed data must never be created in production.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seed cannot run in production.');
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;

  const customerEmail = process.env.SEED_CUSTOMER_EMAIL?.trim().toLowerCase();
  const customerPassword = process.env.SEED_CUSTOMER_PASSWORD;

  if (!adminEmail || !adminPassword || !customerEmail || !customerPassword) {
    throw new Error(
      'Seed credentials are required. Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_CUSTOMER_EMAIL and SEED_CUSTOMER_PASSWORD.',
    );
  }

  if (adminPassword.length < 12 || customerPassword.length < 12) {
    throw new Error('Seed passwords must contain at least 12 characters.');
  }

  if (adminEmail === customerEmail) {
    throw new Error('Admin and customer emails must be different.');
  }

  const [adminPasswordHash, customerPasswordHash] = await Promise.all([
    hashPassword(adminPassword),
    hashPassword(customerPassword),
  ]);

  // Never silently promote an existing account to admin.
  let admin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (admin && admin.role !== 'ADMIN') {
    throw new Error('The configured admin email belongs to a non-admin account.');
  }

  if (!admin) {
    admin = await prisma.user.create({
      data: {
        name: 'Platform Admin',
        email: adminEmail,
        password: adminPasswordHash,
        role: 'ADMIN',
      },
    });
  }

  let customer = await prisma.user.findUnique({
    where: { email: customerEmail },
  });

  if (customer && customer.role !== 'CUSTOMER') {
    throw new Error('The configured customer email belongs to a non-customer account.');
  }

  if (!customer) {
    customer = await prisma.user.create({
      data: {
        name: 'Aarav Sharma',
        email: customerEmail,
        password: customerPasswordHash,
        role: 'CUSTOMER',
      },
    });
  }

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

  const knowledgeSync = await syncCuratedWellnessArticles(prisma);

  console.log(
    `Seed complete: admin=${admin.email}, customer=${customer.email}, brand=${brand.slug}, knowledge=${knowledgeSync.created}+${knowledgeSync.updated}/${knowledgeSync.totalCurated}`,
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
