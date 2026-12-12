-- CreateIndex
CREATE INDEX "Notification_userId_subject_kind_idx" ON "Notification"("userId", "subject", "kind");

-- CreateIndex
CREATE INDEX "WorkflowRun_workflowId_status_idx" ON "WorkflowRun"("workflowId", "status");

-- CreateIndex
CREATE INDEX "WorkflowRunStep_status_idx" ON "WorkflowRunStep"("status");
