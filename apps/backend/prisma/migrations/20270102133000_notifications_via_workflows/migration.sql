-- Sem schema: os avisos dos discos passam a ser do workflow "Discos com problemas".
-- Quem tem servidores Proxmox e ainda não o tem fica com ele, ligado (corre daqui a 2
-- minutos), para os discos continuarem a avisar.
INSERT INTO "Workflow" ("id", "userId", "name", "description", "nodes", "edges", "enabled", "nextRunAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  s."userId",
  'Discos com problemas',
  'De hora a hora lê a saúde dos discos físicos (SMART), das pools ZFS e do storage de cada servidor Proxmox: cada problema abre um aviso, que se atualiza quando muda e fecha sozinho quando passa. Sem este workflow ligado, os discos não avisam. Só lê: nada muda no Proxmox.',
  jsonb_build_array(
    jsonb_build_object(
      'id', 'quando', 'type', 'trigger', 'name', 'De hora a hora', 'note', '', 'x', 0, 'y', 0,
      'config', jsonb_build_object('mode', 'interval', 'everyMinutes', 60)
    ),
    jsonb_build_object(
      'id', 'discos', 'type', 'proxmox', 'name', 'Saúde dos discos', 'note', '', 'x', 300, 'y', 0,
      'config', jsonb_build_object('operation', 'disks.check', 'serverIds', jsonb_build_array(), 'notify', true)
    )
  ),
  jsonb_build_array(
    jsonb_build_object('id', 'e1', 'from', 'quando', 'port', 'out', 'to', 'discos')
  ),
  true,
  now() + interval '2 minutes',
  now()
FROM (SELECT DISTINCT "userId" FROM "ServerConnection") s
WHERE NOT EXISTS (
  SELECT 1 FROM "Workflow" w
  WHERE w."userId" = s."userId"
    AND w."nodes" @> '[{"type": "proxmox", "config": {"operation": "disks.check"}}]'::jsonb
);

-- O "Ping do dongle Zigbee" só abria o aviso "o Home Assistant não está ligado": ganha o
-- ramo "não", que o fecha quando o Home Assistant volta.
UPDATE "Workflow"
SET
  "nodes" = "nodes" || jsonb_build_array(
    jsonb_build_object(
      'id', 'fechar', 'type', 'notify', 'name', 'Fechar o aviso: o Home Assistant voltou',
      'note', '', 'x', 1200, 'y', 100,
      'config', jsonb_build_object('action', 'close', 'dedupeKey', 'ha-{{estado.ieee}}')
    )
  ),
  "edges" = "edges" || jsonb_build_array(
    jsonb_build_object('id', 'e-fechar', 'from', 'semHa', 'port', 'nao', 'to', 'fechar')
  ),
  "updatedAt" = now()
WHERE "nodes" @> '[{"id": "semHa", "type": "if"}, {"id": "avisar", "type": "notify"}]'::jsonb
  AND NOT "nodes" @> '[{"id": "fechar"}]'::jsonb;
