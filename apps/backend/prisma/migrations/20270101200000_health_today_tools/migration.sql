-- O agente de dados de saúde recebe o dia de saúde (health_today) e o registo das tomas (health_dose).
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['health_today']::TEXT[], "updatedAt" = NOW()
WHERE "template" IN ('health-data', 'trainer') AND NOT ('health_today' = ANY("tools"));

UPDATE "Agent"
SET "tools" = "tools" || ARRAY['health_dose']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'health-data' AND NOT ('health_dose' = ANY("tools"));
