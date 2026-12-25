-- O Engenheiro de Smart Home recebe a ferramenta do SONOFF Dongle (Zigbee), só de leitura.
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['zigbee_dongle_status']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'smarthome' AND NOT ('zigbee_dongle_status' = ANY("tools"));
