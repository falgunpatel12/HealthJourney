-- CreateEnum
CREATE TYPE "RoutineRecurrence" AS ENUM ('ONCE', 'DAILY', 'WEEKLY');

-- AlterTable: Assessment.explanation
ALTER TABLE "Assessment"
  ADD COLUMN "explanation" TEXT;

-- AlterTable: RoutineTask recurrence + endDay
ALTER TABLE "RoutineTask"
  ADD COLUMN "endDay" INTEGER,
  ADD COLUMN "recurrence" "RoutineRecurrence" NOT NULL DEFAULT 'DAILY';
