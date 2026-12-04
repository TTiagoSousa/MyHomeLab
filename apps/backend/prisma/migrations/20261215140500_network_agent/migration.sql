-- O Engenheiro de Redes (router e extensores TP-Link, AdGuard, Nginx Proxy Manager) entra nas equipas que já existem, a responder ao Engenheiro de Infraestrutura, com os ficheiros do chat como toda a equipa.
INSERT INTO "Agent" ("id", "userId", "key", "name", "description", "template", "prompt", "extraPrompt", "model", "effort", "tools", "reportsToId", "color", "position", "isActive", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  infra."userId",
  'network',
  'Engenheiro de Redes',
  'Trata da rede: routers e extensores TP-Link (Wi-Fi, dispositivos, DHCP, portas e bloqueios), o DNS e os bloqueios do AdGuard e os domínios e certificados do Nginx Proxy Manager.',
  'network',
  NULL,
  NULL,
  'SONNET',
  'LOW',
  ARRAY['tplink_router_overview', 'tplink_router_clients', 'tplink_router_wifi', 'tplink_router_dhcp', 'tplink_router_port_forwards', 'tplink_router_access', 'tplink_router_wifi_set', 'tplink_router_block', 'tplink_router_access_control', 'tplink_router_reservation', 'tplink_router_port_forward', 'tplink_router_wan_renew', 'tplink_router_reboot', 'adguard_overview', 'adguard_query_log', 'adguard_check_domain', 'adguard_list_filters', 'adguard_get_settings', 'adguard_set_protection', 'adguard_set_domain_rule', 'adguard_set_user_rules', 'adguard_manage_filter', 'adguard_refresh_filters', 'adguard_set_filter_interval', 'adguard_manage_rewrite', 'adguard_set_blocked_services', 'nginx_proxy_manager_overview', 'nginx_proxy_manager_hosts', 'nginx_proxy_manager_host', 'nginx_proxy_manager_create_host', 'nginx_proxy_manager_update_host', 'nginx_proxy_manager_toggle_host', 'nginx_proxy_manager_delete_host', 'nginx_proxy_manager_certificates', 'nginx_proxy_manager_renew_certificate', 'nginx_proxy_manager_access_lists', 'nginx_proxy_manager_audit', 'docs_search', 'docs_read', 'docs_projects', 'docs_layout', 'docs_targets', 'docs_propose', 'docs_write', 'docs_log', 'chat_files_list', 'chat_file_read', 'chat_file_query', 'chat_file_ask']::TEXT[],
  infra."id",
  5,
  (SELECT COALESCE(MAX(a."position"), 0) + 1 FROM "Agent" a WHERE a."userId" = infra."userId"),
  true,
  NOW(),
  NOW()
-- Um só por utilizador, mesmo que ele tenha dois agentes do template 'infra' (responde ao mais antigo).
FROM (
  SELECT DISTINCT ON ("userId") "id", "userId"
  FROM "Agent"
  WHERE "template" = 'infra'
  ORDER BY "userId", "createdAt", "id"
) infra
WHERE NOT EXISTS (SELECT 1 FROM "Agent" x WHERE x."userId" = infra."userId" AND x."key" = 'network');

-- O Engenheiro de Infraestrutura passa a rede ao Engenheiro de Redes.
UPDATE "Agent"
SET "tools" = ARRAY(SELECT tool FROM unnest("tools") AS tool WHERE NOT (tool = ANY(ARRAY['tplink_router_overview', 'tplink_router_clients', 'tplink_router_wifi', 'tplink_router_dhcp', 'tplink_router_port_forwards', 'tplink_router_access', 'tplink_router_wifi_set', 'tplink_router_block', 'tplink_router_access_control', 'tplink_router_reservation', 'tplink_router_port_forward', 'tplink_router_wan_renew', 'tplink_router_reboot', 'adguard_overview', 'adguard_query_log', 'adguard_check_domain', 'adguard_list_filters', 'adguard_get_settings', 'adguard_set_protection', 'adguard_set_domain_rule', 'adguard_set_user_rules', 'adguard_manage_filter', 'adguard_refresh_filters', 'adguard_set_filter_interval', 'adguard_manage_rewrite', 'adguard_set_blocked_services', 'nginx_proxy_manager_overview', 'nginx_proxy_manager_hosts', 'nginx_proxy_manager_host', 'nginx_proxy_manager_create_host', 'nginx_proxy_manager_update_host', 'nginx_proxy_manager_toggle_host', 'nginx_proxy_manager_delete_host', 'nginx_proxy_manager_certificates', 'nginx_proxy_manager_renew_certificate', 'nginx_proxy_manager_access_lists', 'nginx_proxy_manager_audit']::TEXT[]))),
    "description" = CASE
      WHEN "description" = 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do AdGuard (DNS), do Nextcloud e do Forgejo (código e CI).'
      THEN 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do Nextcloud e do Forgejo (código e CI).'
      ELSE "description"
    END,
    "updatedAt" = NOW()
WHERE "template" = 'infra' AND EXISTS (SELECT 1 FROM "Agent" x WHERE x."userId" = "Agent"."userId" AND x."key" = 'network');
