-- O agente de dados de saúde recebe o preparar a consulta (health_visit_prep) e o registo das consultas (health_appointment).
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['health_visit_prep', 'health_appointment']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'health-data' AND NOT ('health_visit_prep' = ANY("tools"));
