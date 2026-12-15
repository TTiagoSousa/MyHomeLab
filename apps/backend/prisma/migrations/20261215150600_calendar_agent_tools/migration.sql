-- O Calendário no CEO e no admin (as instalações que já têm a equipa criada).
UPDATE "Agent" SET "tools" = "tools" || ARRAY(SELECT t FROM unnest(ARRAY['calendar_list','calendar_events','calendar_create','calendar_update','calendar_delete','calendar_create_calendar']::TEXT[]) AS t WHERE NOT (t = ANY("tools"))), "updatedAt" = NOW()
WHERE "template" IN ('ceo','admin');
