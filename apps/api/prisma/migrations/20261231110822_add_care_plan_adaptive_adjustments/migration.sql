-- CreateEnum
CREATE TYPE "CarePlanFeedbackType" AS ENUM ('TOO_EASY', 'TOO_DIFFICULT', 'NOT_RELEVANT', 'HELPFUL', 'NOT_HELPFUL');

-- CreateEnum
CREATE TYPE "CarePlanAdjustmentStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- AlterTable
ALTER TABLE "CarePlanActivity" ADD COLUMN     "feedbackType" "CarePlanFeedbackType";

-- CreateTable
CREATE TABLE "CarePlanAdjustment" (
    "id" TEXT NOT NULL,
    "carePlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "triggerPattern" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "proposedAction" JSONB NOT NULL,
    "status" "CarePlanAdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "safetyNotice" TEXT,
    "citations" JSONB,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarePlanAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CarePlanAdjustment_carePlanId_status_idx" ON "CarePlanAdjustment"("carePlanId", "status");

-- CreateIndex
CREATE INDEX "CarePlanAdjustment_userId_createdAt_idx" ON "CarePlanAdjustment"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "CarePlanAdjustment" ADD CONSTRAINT "CarePlanAdjustment_carePlanId_fkey" FOREIGN KEY ("carePlanId") REFERENCES "CarePlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarePlanAdjustment" ADD CONSTRAINT "CarePlanAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
