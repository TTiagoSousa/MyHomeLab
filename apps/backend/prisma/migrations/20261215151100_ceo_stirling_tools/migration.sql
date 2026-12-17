-- O Jarvis muda os PDF que ele manda no chat pelo Stirling-PDF (as instalações que já têm a equipa criada).
UPDATE "Agent" SET "tools" = "tools" || ARRAY(SELECT t FROM unnest(ARRAY['stirling_overview','stirling_operations','stirling_describe','stirling_run','stirling_results']::TEXT[]) AS t WHERE NOT (t = ANY("tools"))), "updatedAt" = NOW()
WHERE "template" = 'ceo';
