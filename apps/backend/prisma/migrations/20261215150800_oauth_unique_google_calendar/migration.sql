-- A conta Google Calendar também é única por utilizador e email (como o Gmail, o Tasks e o Drive).
-- À parte da migração do enum: o valor novo só se pode usar depois de essa transação acabar.

-- DropIndex
DROP INDEX "ConnectedAccount_oauth_email_key";

-- CreateIndex
CREATE UNIQUE INDEX "ConnectedAccount_oauth_email_key" ON "ConnectedAccount"("userId", "provider", "emailAddress") WHERE (provider = ANY (ARRAY['GMAIL'::"ConnectionProvider", 'OUTLOOK'::"ConnectionProvider", 'GOOGLE_TASKS'::"ConnectionProvider", 'GOOGLE_DRIVE'::"ConnectionProvider", 'GOOGLE_CALENDAR'::"ConnectionProvider"]));
