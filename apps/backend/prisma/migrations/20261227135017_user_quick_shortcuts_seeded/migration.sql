-- AlterTable
ALTER TABLE "User" ADD COLUMN     "quickShortcutsSeededAt" TIMESTAMP(3);

-- Quem já tem atalhos já recebeu os de origem: apagar todos deixa de os trazer de volta.
UPDATE "User" SET "quickShortcutsSeededAt" = NOW()
WHERE EXISTS (SELECT 1 FROM "QuickShortcut" s WHERE s."userId" = "User"."id");
