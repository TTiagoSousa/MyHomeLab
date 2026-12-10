-- AlterTable
ALTER TABLE "ConnectedAccount" ADD COLUMN     "roomId" TEXT;

-- AlterTable
ALTER TABLE "ServerConnection" ADD COLUMN     "roomId" TEXT;

-- CreateTable
CREATE TABLE "HouseRoom" (
    "id" TEXT NOT NULL,
    "houseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HouseRoom_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HouseRoom_houseId_name_key" ON "HouseRoom"("houseId", "name");

-- AddForeignKey
ALTER TABLE "ConnectedAccount" ADD CONSTRAINT "ConnectedAccount_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "HouseRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerConnection" ADD CONSTRAINT "ServerConnection_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "HouseRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseRoom" ADD CONSTRAINT "HouseRoom_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE CASCADE ON UPDATE CASCADE;
