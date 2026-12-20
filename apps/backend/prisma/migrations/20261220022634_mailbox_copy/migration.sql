-- CreateTable
CREATE TABLE "MailboxSync" (
    "accountId" TEXT NOT NULL,
    "historyId" TEXT,
    "pageToken" TEXT,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "copied" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailboxSync_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "MailboxMessage" (
    "accountId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "labelIds" TEXT[],
    "date" TIMESTAMP(3) NOT NULL,
    "from" TEXT NOT NULL DEFAULT '',
    "to" TEXT NOT NULL DEFAULT '',
    "cc" TEXT NOT NULL DEFAULT '',
    "bcc" TEXT NOT NULL DEFAULT '',
    "replyTo" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL DEFAULT '',
    "messageId" TEXT NOT NULL DEFAULT '',
    "references" TEXT NOT NULL DEFAULT '',
    "snippet" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "html" TEXT,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    -- A pesquisa do Email: gerada pelo Postgres (o texto fica nos primeiros 200 mil caracteres,
    -- abaixo do limite do tsvector).
    "search" tsvector GENERATED ALWAYS AS (
        to_tsvector('simple'::regconfig,
            "subject" || ' ' || "from" || ' ' || "to" || ' ' || "cc" || ' ' || left("text", 200000))
    ) STORED,

    CONSTRAINT "MailboxMessage_pkey" PRIMARY KEY ("accountId","id")
);

-- CreateTable
CREATE TABLE "MailboxThread" (
    "accountId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "from" TEXT NOT NULL DEFAULT '',
    "fromEmail" TEXT NOT NULL DEFAULT '',
    "to" TEXT NOT NULL DEFAULT '',
    "snippet" TEXT NOT NULL DEFAULT '',
    "date" TIMESTAMP(3) NOT NULL,
    "unread" BOOLEAN NOT NULL DEFAULT false,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "important" BOOLEAN NOT NULL DEFAULT false,
    "hasAttachments" BOOLEAN NOT NULL DEFAULT false,
    "labelIds" TEXT[],
    "live" BOOLEAN NOT NULL DEFAULT true,
    "messageCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MailboxThread_pkey" PRIMARY KEY ("accountId","id")
);

-- CreateIndex
CREATE INDEX "MailboxMessage_accountId_threadId_idx" ON "MailboxMessage"("accountId", "threadId");

-- CreateIndex
CREATE INDEX "MailboxMessage_search_idx" ON "MailboxMessage" USING GIN ("search");

-- CreateIndex
CREATE INDEX "MailboxThread_accountId_date_idx" ON "MailboxThread"("accountId", "date" DESC);

-- CreateIndex
CREATE INDEX "MailboxThread_labelIds_idx" ON "MailboxThread" USING GIN ("labelIds");

-- AddForeignKey
ALTER TABLE "MailboxSync" ADD CONSTRAINT "MailboxSync_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ConnectedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailboxMessage" ADD CONSTRAINT "MailboxMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ConnectedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailboxThread" ADD CONSTRAINT "MailboxThread_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ConnectedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
