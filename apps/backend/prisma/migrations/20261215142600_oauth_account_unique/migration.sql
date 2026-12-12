-- CreateIndex
CREATE UNIQUE INDEX "ConnectedAccount_oauth_email_key" ON "ConnectedAccount"("userId", "provider", "emailAddress") WHERE (provider IN ('GMAIL', 'OUTLOOK', 'GOOGLE_TASKS', 'GOOGLE_DRIVE'));
