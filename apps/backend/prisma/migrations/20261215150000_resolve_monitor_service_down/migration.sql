-- O vigia dos serviços saiu: os avisos de queda que ele abriu ficariam abertos para sempre.
UPDATE "Notification"
SET "resolvedAt" = NOW()
WHERE "kind" = 'SERVICE_DOWN'
  AND "monitorId" IS NOT NULL
  AND "resolvedAt" IS NULL;
