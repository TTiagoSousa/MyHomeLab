-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "structureHouseId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_structureHouseId_key" ON "Conversation"("structureHouseId");

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_structureHouseId_fkey" FOREIGN KEY ("structureHouseId") REFERENCES "House"("id") ON DELETE SET NULL ON UPDATE CASCADE;
