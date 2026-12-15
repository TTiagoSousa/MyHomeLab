-- CreateTable
CREATE TABLE "Calendar" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Calendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "location" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "recurrence" TEXT,
    "exdates" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[],
    "reminderMinutes" INTEGER,
    "remindedFor" TIMESTAMP(3),
    "links" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "agentName" TEXT,
    "subject" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarSyncSetting" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "intervalMinutes" INTEGER NOT NULL DEFAULT 15,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarSyncSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarSyncGroup" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "TodoSyncScope" NOT NULL DEFAULT 'ALL',
    "listNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "accountIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarSyncGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarSyncLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "remoteListId" TEXT NOT NULL,
    "remoteListName" TEXT NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarSyncLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarSyncItem" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "eventId" TEXT,
    "remoteId" TEXT NOT NULL,
    "localUpdatedAt" TIMESTAMP(3) NOT NULL,
    "remoteUpdatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarSyncItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Calendar_parentId_idx" ON "Calendar"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "Calendar_userId_name_key" ON "Calendar"("userId", "name");

-- CreateIndex
CREATE INDEX "CalendarEvent_userId_startAt_idx" ON "CalendarEvent"("userId", "startAt");

-- CreateIndex
CREATE INDEX "CalendarEvent_calendarId_idx" ON "CalendarEvent"("calendarId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_userId_subject_key" ON "CalendarEvent"("userId", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSyncSetting_userId_key" ON "CalendarSyncSetting"("userId");

-- CreateIndex
CREATE INDEX "CalendarSyncGroup_userId_idx" ON "CalendarSyncGroup"("userId");

-- CreateIndex
CREATE INDEX "CalendarSyncLink_userId_idx" ON "CalendarSyncLink"("userId");

-- CreateIndex
CREATE INDEX "CalendarSyncLink_groupId_idx" ON "CalendarSyncLink"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSyncLink_calendarId_accountId_key" ON "CalendarSyncLink"("calendarId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSyncLink_accountId_remoteListId_key" ON "CalendarSyncLink"("accountId", "remoteListId");

-- CreateIndex
CREATE INDEX "CalendarSyncItem_eventId_idx" ON "CalendarSyncItem"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSyncItem_linkId_remoteId_key" ON "CalendarSyncItem"("linkId", "remoteId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSyncItem_linkId_eventId_key" ON "CalendarSyncItem"("linkId", "eventId");

-- AddForeignKey
ALTER TABLE "Calendar" ADD CONSTRAINT "Calendar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Calendar" ADD CONSTRAINT "Calendar_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Calendar"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "Calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncSetting" ADD CONSTRAINT "CalendarSyncSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncGroup" ADD CONSTRAINT "CalendarSyncGroup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncLink" ADD CONSTRAINT "CalendarSyncLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncLink" ADD CONSTRAINT "CalendarSyncLink_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CalendarSyncGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncLink" ADD CONSTRAINT "CalendarSyncLink_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "Calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncLink" ADD CONSTRAINT "CalendarSyncLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ConnectedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncItem" ADD CONSTRAINT "CalendarSyncItem_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "CalendarSyncLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSyncItem" ADD CONSTRAINT "CalendarSyncItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
