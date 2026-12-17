-- CreateTable
CREATE TABLE "InstanceMode" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "standby" BOOLEAN NOT NULL DEFAULT false,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedBy" TEXT,

    CONSTRAINT "InstanceMode_pkey" PRIMARY KEY ("id")
);
