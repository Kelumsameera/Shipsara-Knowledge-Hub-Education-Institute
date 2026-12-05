/*
  Warnings:

  - Added the required column `body` to the `NotificationDelivery` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DeliveryStatus" ADD VALUE 'DEV_LOGGED';
ALTER TYPE "DeliveryStatus" ADD VALUE 'SKIPPED';

-- DropIndex
DROP INDEX "NotificationDelivery_status_idx";

-- AlterTable
ALTER TABLE "NotificationDelivery" ADD COLUMN     "body" TEXT NOT NULL,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "subject" TEXT;

-- CreateIndex
CREATE INDEX "NotificationDelivery_status_nextAttemptAt_idx" ON "NotificationDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_providerMsgId_idx" ON "NotificationDelivery"("providerMsgId");
