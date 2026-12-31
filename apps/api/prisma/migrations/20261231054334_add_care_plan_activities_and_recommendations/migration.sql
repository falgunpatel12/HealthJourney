-- CreateEnum
CREATE TYPE "CarePlanActivityCategory" AS ENUM ('FITNESS', 'HABITS', 'NUTRITION', 'SLEEP', 'STRESS', 'CONSISTENCY');

-- CreateEnum
CREATE TYPE "CarePlanActivityStatus" AS ENUM ('PENDING', 'COMPLETED', 'SKIPPED');

-- DropForeignKey
ALTER TABLE "CarePlan" DROP CONSTRAINT "CarePlan_brandId_fkey";

-- DropIndex
DROP INDEX "KnowledgeChunk_embedding_hnsw_idx";

-- AlterTable
ALTER TABLE "CarePlan" ADD COLUMN     "goal" TEXT,
ADD COLUMN     "isAiGenerated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "metadata" JSONB,
ALTER COLUMN "brandId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CarePlanActivity" (
    "id" TEXT NOT NULL,
    "carePlanId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "CarePlanActivityCategory" NOT NULL DEFAULT 'HABITS',
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "estimatedDuration" INTEGER NOT NULL DEFAULT 15,
    "status" "CarePlanActivityStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarePlanActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarePlanRecommendation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "CarePlanActivityCategory" NOT NULL DEFAULT 'HABITS',
    "description" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "suggestedDuration" TEXT,
    "citations" JSONB,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarePlanRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CarePlanActivity_carePlanId_scheduledDate_idx" ON "CarePlanActivity"("carePlanId", "scheduledDate");

-- CreateIndex
CREATE INDEX "CarePlanActivity_carePlanId_status_idx" ON "CarePlanActivity"("carePlanId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CarePlanActivity_carePlanId_scheduledDate_title_key" ON "CarePlanActivity"("carePlanId", "scheduledDate", "title");

-- CreateIndex
CREATE INDEX "CarePlanRecommendation_userId_createdAt_idx" ON "CarePlanRecommendation"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CarePlanRecommendation_userId_contentHash_key" ON "CarePlanRecommendation"("userId", "contentHash");

-- CreateIndex
CREATE INDEX "CarePlan_userId_status_idx" ON "CarePlan"("userId", "status");

-- AddForeignKey
ALTER TABLE "CarePlan" ADD CONSTRAINT "CarePlan_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarePlanActivity" ADD CONSTRAINT "CarePlanActivity_carePlanId_fkey" FOREIGN KEY ("carePlanId") REFERENCES "CarePlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarePlanRecommendation" ADD CONSTRAINT "CarePlanRecommendation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
