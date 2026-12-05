-- O registo dos agentes: os tokens e o custo estimado (euros) de cada trabalho, nas linhas do fim.
ALTER TABLE "AgentLog" ADD COLUMN "tokensIn" INTEGER,
ADD COLUMN "tokensOut" INTEGER,
ADD COLUMN "costEur" DOUBLE PRECISION;

-- O que ficou por fazer na passagem da rede para o Engenheiro de Redes (20261215140500_network_agent).
-- "O Engenheiro de Redes" é o agente do template 'network' com a chave 'network'; "o infra" é o
-- agente mais antigo do template 'infra' de cada utilizador (o mesmo a quem a migração o ligou).

-- 1. As permissões por app (Apps → página da app → Agentes) que o infra tinha no router TP-Link, no
--    AdGuard e no Nginx Proxy Manager passam a valer também para o Engenheiro de Redes — sem isto,
--    um router só de leitura para o infra ficava com tudo para o novo agente. Só onde o Engenheiro
--    de Redes ainda não tem nenhuma destas permissões (alguém já as escolheu).
INSERT INTO "AgentAppAccess" ("id", "userId", "targetType", "targetId", "agentKey", "level", "updatedAt")
SELECT gen_random_uuid()::text, access."userId", access."targetType", access."targetId", 'network', access."level", NOW()
FROM "AgentAppAccess" access
JOIN (
  SELECT DISTINCT ON ("userId") "userId", "key"
  FROM "Agent"
  WHERE "template" = 'infra'
  ORDER BY "userId", "createdAt", "id"
) infra ON infra."userId" = access."userId" AND infra."key" = access."agentKey"
JOIN "ConnectedAccount" app ON access."targetType" = 'APP' AND app."id" = access."targetId"
  AND app."provider"::text IN ('TPLINK_ROUTER', 'ADGUARD', 'NGINX_PROXY_MANAGER')
WHERE EXISTS (
    SELECT 1 FROM "Agent" net
    WHERE net."userId" = access."userId" AND net."key" = 'network' AND net."template" = 'network'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "AgentAppAccess" mine
    JOIN "ConnectedAccount" mineApp ON mine."targetType" = 'APP' AND mineApp."id" = mine."targetId"
    WHERE mine."userId" = access."userId" AND mine."agentKey" = 'network'
      AND mineApp."provider"::text IN ('TPLINK_ROUTER', 'ADGUARD', 'NGINX_PROXY_MANAGER')
  )
ON CONFLICT ("userId", "targetType", "targetId", "agentKey") DO NOTHING;

-- 2. Quem já tinha um agente seu com a chave 'network' não recebeu o Engenheiro de Redes, mas o
--    infra perdeu na mesma as ferramentas da rede (a migração só via a chave). Voltam ao infra, e
--    com elas a descrição que fala do AdGuard.
UPDATE "Agent"
SET "tools" = "tools" || ARRAY(
      SELECT tool FROM unnest(ARRAY['tplink_router_overview', 'tplink_router_clients', 'tplink_router_wifi', 'tplink_router_dhcp', 'tplink_router_port_forwards', 'tplink_router_access', 'tplink_router_wifi_set', 'tplink_router_block', 'tplink_router_access_control', 'tplink_router_reservation', 'tplink_router_port_forward', 'tplink_router_wan_renew', 'tplink_router_reboot', 'adguard_overview', 'adguard_query_log', 'adguard_check_domain', 'adguard_list_filters', 'adguard_get_settings', 'adguard_set_protection', 'adguard_set_domain_rule', 'adguard_set_user_rules', 'adguard_manage_filter', 'adguard_refresh_filters', 'adguard_set_filter_interval', 'adguard_manage_rewrite', 'adguard_set_blocked_services', 'nginx_proxy_manager_overview', 'nginx_proxy_manager_hosts', 'nginx_proxy_manager_host', 'nginx_proxy_manager_create_host', 'nginx_proxy_manager_update_host', 'nginx_proxy_manager_toggle_host', 'nginx_proxy_manager_delete_host', 'nginx_proxy_manager_certificates', 'nginx_proxy_manager_renew_certificate', 'nginx_proxy_manager_access_lists', 'nginx_proxy_manager_audit']::TEXT[]) AS tool
      WHERE NOT tool = ANY("tools")
    ),
    "description" = CASE
      WHEN "description" = 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do Nextcloud e do Forgejo (código e CI).'
      THEN 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do AdGuard (DNS), do Nextcloud e do Forgejo (código e CI).'
      ELSE "description"
    END,
    "updatedAt" = NOW()
WHERE "template" = 'infra'
  AND EXISTS (
    SELECT 1 FROM "Agent" own
    WHERE own."userId" = "Agent"."userId" AND own."key" = 'network' AND own."template" IS DISTINCT FROM 'network'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Agent" net
    WHERE net."userId" = "Agent"."userId" AND net."template" = 'network'
  );

-- 3. As descrições antigas do infra (de templates anteriores) que ainda falam do AdGuard, do
--    TP-Link, do Nginx Proxy Manager ou do Plane: reconhecem-se pelo princípio de todas as versões
--    do site ("Vigia… os servidores (Proxmox…"); uma escrita por ele fica como está. Com o
--    Engenheiro de Redes, passa à de agora; sem ele, só sai o Plane (o AdGuard ainda é do infra).
UPDATE "Agent"
SET "description" = 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do Nextcloud e do Forgejo (código e CI).',
    "updatedAt" = NOW()
WHERE "template" = 'infra'
  AND "description" LIKE 'Vigia%os servidores (Proxmox%'
  AND "description" ~ '(AdGuard|TP-Link|Nginx Proxy Manager|Plane)'
  AND EXISTS (
    SELECT 1 FROM "Agent" net
    WHERE net."userId" = "Agent"."userId" AND net."key" = 'network' AND net."template" = 'network'
  );

UPDATE "Agent"
SET "description" = 'Vigia, estuda e mantém os servidores (Proxmox, serviços e alertas, discos e backups), estuda e faz as atualizações das apps com a tua aprovação, corre comandos e trata do AdGuard (DNS), do Nextcloud e do Forgejo (código e CI).',
    "updatedAt" = NOW()
WHERE "template" = 'infra'
  AND "description" LIKE 'Vigia%os servidores (Proxmox%'
  AND "description" LIKE '%Plane%'
  AND NOT EXISTS (
    SELECT 1 FROM "Agent" net
    WHERE net."userId" = "Agent"."userId" AND net."key" = 'network' AND net."template" = 'network'
  );

-- 4. Um Engenheiro de Redes a responder a um infra desligado ficava sem ninguém que lhe pedisse
--    trabalho: passa a responder ao CEO (o de topo).
UPDATE "Agent" net
SET "reportsToId" = (
      SELECT root."id" FROM "Agent" root
      WHERE root."userId" = net."userId" AND root."reportsToId" IS NULL
      ORDER BY root."createdAt", root."id"
      LIMIT 1
    ),
    "updatedAt" = NOW()
FROM "Agent" boss
WHERE boss."id" = net."reportsToId"
  AND boss."isActive" = false
  AND net."key" = 'network' AND net."template" = 'network'
  AND EXISTS (
    SELECT 1 FROM "Agent" root WHERE root."userId" = net."userId" AND root."reportsToId" IS NULL
  );

-- 5. As ferramentas dos workflows ficam só com o CEO: 20261215140700_workflow_tools deu-as a quem
--    tinha schedule_create, e isso apanhou o infra (e outros). Os templates só as dão ao CEO.
UPDATE "Agent"
SET "tools" = ARRAY(
      SELECT tool FROM unnest("tools") AS tool
      WHERE NOT (tool = ANY(ARRAY['workflow_list', 'workflow_get', 'workflow_create', 'workflow_update', 'workflow_run', 'workflow_runs']::TEXT[]))
    ),
    "updatedAt" = NOW()
WHERE "reportsToId" IS NOT NULL
  AND "template" IS DISTINCT FROM 'ceo'
  AND "tools" && ARRAY['workflow_list', 'workflow_get', 'workflow_create', 'workflow_update', 'workflow_run', 'workflow_runs']::TEXT[];

-- 6. Os documentos da rede ligados ao infra passam a estar ligados também ao Engenheiro de Redes:
--    as "Regras gerais do servidor" (do arranque, ligadas ao infra e ao Operador Proxmox) e o
--    "AdGuard – como se mexe no DNS" (do conjunto de exemplo).
INSERT INTO "DocLink" ("id", "docId", "type", "targetId", "label")
SELECT gen_random_uuid()::text, doc."id", 'AGENT', net."key", net."name"
FROM "Doc" doc
JOIN "Agent" net ON net."userId" = doc."userId" AND net."key" = 'network' AND net."template" = 'network'
WHERE (lower(doc."title") = lower('Regras gerais do servidor') OR doc."title" ILIKE 'AdGuard – como se mexe no DNS')
  AND EXISTS (
    SELECT 1 FROM "DocLink" link
    WHERE link."docId" = doc."id" AND link."type" = 'AGENT' AND link."targetId" IN ('infra', 'proxmox')
  )
ON CONFLICT ("docId", "type", "targetId") DO NOTHING;
