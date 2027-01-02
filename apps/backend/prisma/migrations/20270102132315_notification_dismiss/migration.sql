-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dismissedAt" TIMESTAMP(3),
ADD COLUMN     "muted" BOOLEAN NOT NULL DEFAULT false;
