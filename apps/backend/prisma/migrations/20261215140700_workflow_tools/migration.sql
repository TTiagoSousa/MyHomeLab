-- As ferramentas dos workflows para quem já agenda disparos (o Jarvis): ver, criar, mudar e correr.
UPDATE "Agent"
SET "tools" = "tools" || ARRAY(
  SELECT tool FROM unnest(ARRAY['workflow_list', 'workflow_get', 'workflow_create', 'workflow_update', 'workflow_run', 'workflow_runs']) AS tool
  WHERE NOT tool = ANY("tools")
)
WHERE 'schedule_create' = ANY("tools");
