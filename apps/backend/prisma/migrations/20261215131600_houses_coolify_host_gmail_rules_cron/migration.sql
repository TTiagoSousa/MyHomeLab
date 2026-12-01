-- As regras de email passam a correr pelo cron job "gmail.rules_run" de cada conta Gmail:
-- a frequência que cada conta tinha fica no cron job, e o campo próprio sai.
INSERT INTO "CronJob" ("id", "userId", "accountId", "key", "intervalMinutes", "nextRunAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "userId", "id", 'gmail.rules_run',
  CASE "runFrequency"
    WHEN 'EVERY_15_MINUTES' THEN 15
    WHEN 'EVERY_30_MINUTES' THEN 30
    WHEN 'HOURLY' THEN 60
    WHEN 'EVERY_2_HOURS' THEN 360
    WHEN 'EVERY_4_HOURS' THEN 360
    WHEN 'EVERY_6_HOURS' THEN 360
    WHEN 'EVERY_8_HOURS' THEN 720
    WHEN 'DAILY' THEN 1440
    ELSE 10080
  END,
  NOW(), NOW(), NOW()
FROM "ConnectedAccount"
WHERE "provider" = 'GMAIL' AND "disconnectedAt" IS NULL
ON CONFLICT ("accountId", "key") DO NOTHING;

-- As propostas que passavam a regra sozinhas ao fim de uns dias passam ao modo automático
-- do cron job "gmail.rule_proposals"; as outras ficam à espera de quem aceita.
UPDATE "CronJob" c
SET "options" = jsonb_build_object('mode', CASE WHEN a."autoImplementProposalsAfterDays" IS NOT NULL THEN 'auto' ELSE 'approve' END)
FROM "ConnectedAccount" a
WHERE c."accountId" = a."id" AND c."key" = 'gmail.rule_proposals';

-- AlterTable
ALTER TABLE "ConnectedAccount" DROP COLUMN "autoImplementProposalsAfterDays",
DROP COLUMN "runFrequency",
ADD COLUMN     "hostAccountId" TEXT,
ADD COLUMN     "hostResourceName" TEXT,
ADD COLUMN     "hostResourceUuid" TEXT,
ADD COLUMN     "houseId" TEXT;

-- AlterTable
ALTER TABLE "ServerConnection" ADD COLUMN     "houseId" TEXT;

-- CreateTable
CREATE TABLE "House" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "House_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "House_userId_name_key" ON "House"("userId", "name");

-- AddForeignKey
ALTER TABLE "ConnectedAccount" ADD CONSTRAINT "ConnectedAccount_hostAccountId_fkey" FOREIGN KEY ("hostAccountId") REFERENCES "ConnectedAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectedAccount" ADD CONSTRAINT "ConnectedAccount_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerConnection" ADD CONSTRAINT "ServerConnection_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "House" ADD CONSTRAINT "House_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
