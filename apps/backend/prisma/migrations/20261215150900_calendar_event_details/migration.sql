-- Os eventos ganham etiquetas, cor, vários lembretes, estado, ocupado/livre, privacidade,
-- convidados, videochamada e ocorrências mudadas; os calendários podem ser subscrições.
-- CreateEnum
CREATE TYPE "CalendarEventStatus" AS ENUM ('CONFIRMED', 'TENTATIVE');

-- CreateEnum
CREATE TYPE "CalendarVisibility" AS ENUM ('DEFAULT', 'PUBLIC', 'PRIVATE', 'CONFIDENTIAL');

-- AlterTable
ALTER TABLE "Calendar" ADD COLUMN     "fetchError" TEXT,
ADD COLUMN     "fetchedAt" TIMESTAMP(3),
ADD COLUMN     "sourceUrl" TEXT;

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "attendees" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "busy" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "color" TEXT,
ADD COLUMN     "conferenceUrl" TEXT,
ADD COLUMN     "meetRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifyGuests" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "organizer" TEXT,
ADD COLUMN     "originalStart" TIMESTAMP(3),
ADD COLUMN     "remindedAt" TIMESTAMP(3),
ADD COLUMN     "reminders" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "seriesId" TEXT,
ADD COLUMN     "sourceUid" TEXT,
ADD COLUMN     "status" "CalendarEventStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN     "visibility" "CalendarVisibility" NOT NULL DEFAULT 'DEFAULT';

-- O lembrete único passa a ser o primeiro da lista; o aviso já dado mantém-se (início − minutos).
UPDATE "CalendarEvent" SET "reminders" = ARRAY["reminderMinutes"] WHERE "reminderMinutes" IS NOT NULL;
UPDATE "CalendarEvent" SET "remindedAt" = "remindedFor" - make_interval(mins => "reminderMinutes")
  WHERE "remindedFor" IS NOT NULL AND "reminderMinutes" IS NOT NULL;
ALTER TABLE "CalendarEvent" DROP COLUMN "remindedFor", DROP COLUMN "reminderMinutes";

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_seriesId_originalStart_key" ON "CalendarEvent"("seriesId", "originalStart");

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
