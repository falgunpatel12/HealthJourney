-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CarePlanActivityCategory" ADD VALUE 'HYDRATION';
ALTER TYPE "CarePlanActivityCategory" ADD VALUE 'MINDFULNESS';
ALTER TYPE "CarePlanActivityCategory" ADD VALUE 'GENERAL_WELLNESS';

-- AlterTable
ALTER TABLE "CarePlanActivity" ADD COLUMN     "scheduledTime" TEXT;
