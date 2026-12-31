-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "expoReceiptStatus" TEXT,
ADD COLUMN     "receiptCheckedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "NotificationDeliveryAttempt" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "deviceTokenId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'EXPO',
    "status" TEXT NOT NULL,
    "ticketId" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_notificationId_createdAt_idx" ON "NotificationDeliveryAttempt"("notificationId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_ticketId_idx" ON "NotificationDeliveryAttempt"("ticketId");

-- CreateIndex
CREATE INDEX "Notification_status_expoTicketId_receiptCheckedAt_idx" ON "Notification"("status", "expoTicketId", "receiptCheckedAt");

-- AddForeignKey
ALTER TABLE "NotificationDeliveryAttempt" ADD CONSTRAINT "NotificationDeliveryAttempt_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDeliveryAttempt" ADD CONSTRAINT "NotificationDeliveryAttempt_deviceTokenId_fkey" FOREIGN KEY ("deviceTokenId") REFERENCES "DeviceToken"("id") ON DELETE SET NULL ON UPDATE CASCADE;
