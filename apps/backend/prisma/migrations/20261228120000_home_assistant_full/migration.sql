-- O Engenheiro de Smart Home passa a ter o Home Assistant todo: dashboards e recursos, áreas, pisos, etiquetas e dispositivos, helpers, integrações (e os fluxos para as acrescentar), HACS, backups, histórico, templates e um comando WebSocket livre (este pede sempre o sim dele).
UPDATE "Agent"
SET "tools" = "tools" || ARRAY['ha_list_dashboards', 'ha_get_dashboard', 'ha_list_registry', 'ha_list_helpers', 'ha_hacs_list', 'ha_history', 'ha_render_template', 'ha_save_dashboard', 'ha_manage_dashboard', 'ha_manage_registry', 'ha_update_device', 'ha_manage_helper', 'ha_integration', 'ha_config_flow', 'ha_hacs', 'ha_backups', 'ha_websocket']::TEXT[], "updatedAt" = NOW()
WHERE "template" = 'smarthome' AND NOT ('ha_list_dashboards' = ANY("tools"));

UPDATE "Agent"
SET "description" = 'Trata da casa no Home Assistant: vê e controla dispositivos (luzes, clima, estores, cenas), organiza entidades, dispositivos, áreas, pisos e etiquetas, cria, afina ou apaga automações, scripts, cenas, helpers e dashboards, acrescenta integrações e instala do HACS.', "updatedAt" = NOW()
WHERE "template" = 'smarthome' AND "description" = 'Trata da casa no Home Assistant: vê e controla dispositivos (luzes, clima, estores, cenas), organiza entidades e áreas, e cria, afina ou apaga automações, scripts e cenas.';
