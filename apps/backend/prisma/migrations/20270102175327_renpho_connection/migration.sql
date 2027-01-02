-- AlterTable
ALTER TABLE "MeasurementDevice" ADD COLUMN     "externalId" TEXT;

-- AlterTable
ALTER TABLE "WeightEntry" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" TEXT;

-- CreateTable
CREATE TABLE "RenphoConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "token" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "renphoUserId" TEXT,
    "accountName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "runFrequency" "RunFrequency" NOT NULL DEFAULT 'EVERY_6_HOURS',
    "lastRunAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastCreated" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RenphoConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RenphoConnection_userId_key" ON "RenphoConnection"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeightEntry_userId_source_externalId_key" ON "WeightEntry"("userId", "source", "externalId");

-- AddForeignKey
ALTER TABLE "RenphoConnection" ADD CONSTRAINT "RenphoConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
