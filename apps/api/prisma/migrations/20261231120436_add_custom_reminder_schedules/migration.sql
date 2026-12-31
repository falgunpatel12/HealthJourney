-- CreateEnum
CREATE TYPE "ReminderFrequency" AS ENUM ('DAILY', 'WEEKLY', 'CUSTOM_DAYS');

-- CreateTable
CREATE TABLE "ReminderSchedule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "CarePlanActivityCategory" NOT NULL DEFAULT 'GENERAL_WELLNESS',
    "frequency" "ReminderFrequency" NOT NULL DEFAULT 'DAILY',
    "reminderTime" TEXT NOT NULL,
    "daysOfWeek" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "isPaused" BOOLEAN NOT NULL DEFAULT false,
    "lastTriggeredDateKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReminderSchedule_userId_isPaused_idx" ON "ReminderSchedule"("userId", "isPaused");

-- CreateIndex
CREATE INDEX "ReminderSchedule_isPaused_reminderTime_idx" ON "ReminderSchedule"("isPaused", "reminderTime");

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
