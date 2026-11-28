-- As propostas de regras passam a correr pelo cron job "gmail.rule_proposals" de cada conta:
-- a frequência que cada conta tinha fica no cron job, e o campo próprio sai.
INSERT INTO "CronJob" ("id", "userId", "accountId", "key", "intervalMinutes", "nextRunAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "userId", "id", 'gmail.rule_proposals',
  CASE "proposalFrequency"
    WHEN 'EVERY_15_MINUTES' THEN 60
    WHEN 'EVERY_30_MINUTES' THEN 60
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
WHERE "provider" = 'GMAIL' AND "proposalFrequency" IS NOT NULL
ON CONFLICT ("accountId", "key") DO UPDATE SET "intervalMinutes" = EXCLUDED."intervalMinutes", "nextRunAt" = EXCLUDED."nextRunAt";

-- AlterTable
ALTER TABLE "ConnectedAccount" DROP COLUMN "proposalFrequency";
