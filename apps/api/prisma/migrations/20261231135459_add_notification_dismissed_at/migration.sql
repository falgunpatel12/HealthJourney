-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "dismissedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Notification_userId_dismissedAt_createdAt_idx" ON "Notification"("userId", "dismissedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_dismissedAt_readAt_idx" ON "Notification"("userId", "dismissedAt", "readAt");
