-- AlterTable
ALTER TABLE "ConnectedAccount" ADD COLUMN     "accountWide" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "allowDelete" BOOLEAN NOT NULL DEFAULT false;
