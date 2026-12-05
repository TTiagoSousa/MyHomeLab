-- O cron job "Regras do email para um documento" sai: passa a ser um workflow. Quem o tinha
-- ligado (em qualquer conta) fica com um workflow ligado que corre todos os dias à
-- meia-noite (Lisboa) para essas contas e acaba num "Finalizado".
INSERT INTO "Workflow" ("id", "userId", "name", "nodes", "edges", "enabled", "nextRunAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."userId",
  'Regras do email para um documento',
  jsonb_build_array(
    jsonb_build_object(
      'id', 'quando', 'type', 'trigger', 'name', 'Todos os dias à meia-noite',
      'note', '', 'x', 0, 'y', 0,
      'config', jsonb_build_object('mode', 'schedule', 'repeat', 'DAILY', 'time', '00:00')
    ),
    jsonb_build_object(
      'id', 'documento', 'type', 'gmail', 'name', 'Escrever as regras',
      'note', '', 'x', 320, 'y', 0,
      'config', jsonb_build_object('operation', 'rules.doc', 'accountIds', jsonb_agg(c."accountId"))
    ),
    jsonb_build_object(
      'id', 'fim', 'type', 'stop', 'name', 'Finalizado', 'note', '', 'x', 640, 'y', 0,
      'config', jsonb_build_object('status', 'done', 'message', '{{documento.written}} regras escritas')
    )
  ),
  jsonb_build_array(
    jsonb_build_object('id', 'e1', 'from', 'quando', 'port', 'out', 'to', 'documento'),
    jsonb_build_object('id', 'e2', 'from', 'documento', 'port', 'out', 'to', 'fim')
  ),
  true,
  (date_trunc('day', now() AT TIME ZONE 'Europe/Lisbon') + interval '1 day') AT TIME ZONE 'Europe/Lisbon',
  now()
FROM "CronJob" c
WHERE c."key" = 'gmail.rules_doc'
  AND c."enabled" = true
  AND c."intervalMinutes" > 0
  AND c."accountId" IS NOT NULL
  -- Quem já tem um workflow ligado que escreve as regras não fica com outro.
  AND NOT EXISTS (
    SELECT 1 FROM "Workflow" w
    WHERE w."userId" = c."userId"
      AND w."enabled" = true
      AND w."nodes" @> '[{"type": "gmail", "config": {"operation": "rules.doc"}}]'::jsonb
  )
GROUP BY c."userId";

-- As execuções (CronJobRun) vão com elas (ON DELETE CASCADE).
DELETE FROM "CronJob" WHERE "key" = 'gmail.rules_doc';
