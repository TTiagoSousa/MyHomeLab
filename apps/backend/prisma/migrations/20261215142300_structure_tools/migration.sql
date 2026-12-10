-- As ferramentas do diagrama da estrutura (Casa e lab → Estrutura) para o Jarvis e para quem já vê os servidores.
UPDATE "Agent"
SET "tools" = "tools" || ARRAY(
  SELECT tool FROM unnest(ARRAY['structure_get', 'structure_save', 'structure_generate']) AS tool
  WHERE NOT tool = ANY("tools")
)
WHERE "key" = 'ceo' OR 'list_servers' = ANY("tools");
