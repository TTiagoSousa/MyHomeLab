-- As etiquetas e as horas livres do Calendário no CEO e no admin (as instalações que já têm a equipa criada).
UPDATE "Agent" SET "tools" = "tools" || ARRAY(SELECT t FROM unnest(ARRAY['calendar_tags','calendar_free']::TEXT[]) AS t WHERE NOT (t = ANY("tools"))), "updatedAt" = NOW()
WHERE "template" IN ('ceo','admin');
