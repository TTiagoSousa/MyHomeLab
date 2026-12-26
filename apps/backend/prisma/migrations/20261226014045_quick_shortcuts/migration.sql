-- CreateEnum
CREATE TYPE "QuickShortcutKind" AS ENUM ('INTAKE', 'WATER', 'WEIGHT', 'MOOD');

-- CreateTable
CREATE TABLE "QuickShortcut" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "QuickShortcutKind" NOT NULL,
    "label" TEXT,
    "icon" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuickShortcut_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuickShortcut_userId_position_idx" ON "QuickShortcut"("userId", "position");

-- AddForeignKey
ALTER TABLE "QuickShortcut" ADD CONSTRAINT "QuickShortcut_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
