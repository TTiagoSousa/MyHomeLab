-- Os backups do próprio MyHomeLab saem (destinos, tarefas, execuções, a password do backup
-- completo e o dump diário): passam a ser feitos pelo PBS. Os avisos deles vão também,
-- antes de o tipo BACKUP_FAILED sair da lista.
DELETE FROM "Notification"
WHERE "kind" = 'BACKUP_FAILED'
   OR "subject" IN ('system:db-backup', 'system:db-backup-offsite')
   OR "subject" LIKE 'backup:%';

-- AlterEnum
BEGIN;
CREATE TYPE "NotificationKind_new" AS ENUM ('SERVICE_DOWN', 'MACHINE_MISSING', 'APP_UPDATE', 'DISK_PROBLEM', 'DISK_WARNING', 'CERT_EXPIRED', 'CERT_EXPIRING', 'APP_PROBLEM', 'APP_WARNING', 'AGENT_NOTICE');
ALTER TABLE "Notification" ALTER COLUMN "kind" TYPE "NotificationKind_new" USING ("kind"::text::"NotificationKind_new");
ALTER TYPE "NotificationKind" RENAME TO "NotificationKind_old";
ALTER TYPE "NotificationKind_new" RENAME TO "NotificationKind";
DROP TYPE "public"."NotificationKind_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "BackupDestination" DROP CONSTRAINT "BackupDestination_accountId_fkey";

-- DropForeignKey
ALTER TABLE "BackupDestination" DROP CONSTRAINT "BackupDestination_userId_fkey";

-- DropForeignKey
ALTER TABLE "BackupJob" DROP CONSTRAINT "BackupJob_accountId_fkey";

-- DropForeignKey
ALTER TABLE "BackupJob" DROP CONSTRAINT "BackupJob_destinationId_fkey";

-- DropForeignKey
ALTER TABLE "BackupJob" DROP CONSTRAINT "BackupJob_userId_fkey";

-- DropForeignKey
ALTER TABLE "BackupRun" DROP CONSTRAINT "BackupRun_jobId_fkey";

-- DropTable
DROP TABLE "BackupDestination";

-- DropTable
DROP TABLE "BackupJob";

-- DropTable
DROP TABLE "BackupRun";

-- DropTable
DROP TABLE "InstanceBackupSetting";

-- DropEnum
DROP TYPE "BackupDestinationKind";

-- DropEnum
DROP TYPE "BackupRetention";

-- DropEnum
DROP TYPE "BackupRunStatus";
