-- O cron job "Correr as regras do email" sai: quem decide quando as regras correm passa a
-- ser um workflow. Cada cron job destes que estava ligado vira um workflow ligado, com o
-- mesmo intervalo (no máximo 1440 min, o limite do "De X em X") e a mesma conta.
INSERT INTO "Workflow" ("id", "userId", "name", "nodes", "edges", "enabled", "nextRunAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c."userId",
  'Correr as regras do email' || COALESCE(' · ' || a."emailAddress", ''),
  jsonb_build_array(
    jsonb_build_object(
      'id', 'quando', 'type', 'trigger', 'name', 'De ' || LEAST(c."intervalMinutes", 1440) || ' em ' || LEAST(c."intervalMinutes", 1440) || ' minutos',
      'note', '', 'x', 0, 'y', 0,
      'config', jsonb_build_object('mode', 'interval', 'everyMinutes', GREATEST(5, LEAST(c."intervalMinutes", 1440)))
    ),
    jsonb_build_object(
      'id', 'regras', 'type', 'gmail', 'name', 'Correr as regras',
      'note', 'Sem IA: o mesmo que o "Correr agora" das regras.', 'x', 320, 'y', 0,
      'config', jsonb_build_object('operation', 'rules.run', 'accountIds', jsonb_build_array(c."accountId"))
    ),
    jsonb_build_object(
      'id', 'fim', 'type', 'stop', 'name', 'Finalizado', 'note', '', 'x', 640, 'y', 0,
      'config', jsonb_build_object('status', 'done', 'message', '{{regras.changed}} emails alterados')
    )
  ),
  jsonb_build_array(
    jsonb_build_object('id', 'e1', 'from', 'quando', 'port', 'out', 'to', 'regras'),
    jsonb_build_object('id', 'e2', 'from', 'regras', 'port', 'out', 'to', 'fim')
  ),
  true,
  COALESCE(c."nextRunAt", now()),
  now()
FROM "CronJob" c
LEFT JOIN "ConnectedAccount" a ON a."id" = c."accountId"
WHERE c."key" = 'gmail.rules_run'
  AND c."enabled" = true
  AND c."intervalMinutes" > 0
  AND c."accountId" IS NOT NULL
  -- Quem já tem um workflow ligado que corre as regras não fica com outro (corriam a dobrar).
  AND NOT EXISTS (
    SELECT 1 FROM "Workflow" w
    WHERE w."userId" = c."userId"
      AND w."enabled" = true
      AND w."nodes" @> '[{"type": "gmail", "config": {"operation": "rules.run"}}]'::jsonb
  );

-- As execuções (CronJobRun) vão com elas (ON DELETE CASCADE).
DELETE FROM "CronJob" WHERE "key" = 'gmail.rules_run';
