import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  HaConfigKind,
  HaState,
  HomeAssistantClient,
  createHomeAssistantClient,
} from 'src/home-assistant/home-assistant.client';
import { HaUpdateGroup, haUpdates } from 'src/home-assistant/helpers/haUpdates';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { renderTemplate } from '../helpers/renderTemplate';
import { HaOperation, haOperation } from '../homeAssistantOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

/**
 * O nó "Home Assistant", sem IA: cada operação é uma rota da API do HA (REST ou
 * WebSocket) na conta escolhida. Os textos longos ficam cortados para não encher a
 * execução; o que muda alguma coisa só corre a sério fora do "Testar passo" simulado.
 */

const MAX_ITEMS = 500;
const MAX_TEXT = 20_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const LOG_LINES = 500;
const HOUR = 3_600_000;
const CONFIG_KINDS: HaConfigKind[] = ['automation', 'script', 'scene'];
const PERIODS = ['5minute', 'hour', 'day', 'week', 'month'] as const;
type Period = (typeof PERIODS)[number];
const GROUPS: HaUpdateGroup[] = [
  'system',
  'addons',
  'hacs',
  'firmware',
  'other',
];

const cut = (text: string, max = MAX_TEXT) =>
  text.length > max ? `${text.slice(0, max)}\n… (cortado)` : text;

const json = (value: unknown) => cut(JSON.stringify(value, null, 2));

const nameOf = (state: HaState) =>
  typeof state.attributes.friendly_name === 'string'
    ? state.attributes.friendly_name
    : state.entity_id;

/** Um campo com {{…}} já trocado. */
const field = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** Um campo que leva JSON (dados de um serviço, uma automação…); vazio = {}. */
function jsonField(context: NodeContext, key: string, label: string) {
  const text = field(context, key);
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error();
    }
    return value as Record<string, unknown>;
  } catch {
    throw new Error(
      `${label} tem de ser um objeto JSON, ex.: {"brightness": 120}.`,
    );
  }
}

function required(context: NodeContext, key: string, label: string) {
  const value = field(context, key);
  if (!value) throw new Error(`Falta ${label}.`);
  return value;
}

/** Uma ou várias entidades, separadas por vírgulas ou linhas. */
const entityList = (context: NodeContext) =>
  field(context, 'entityId')
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

const hoursOf = (context: NodeContext, fallback: number) =>
  Math.min(24 * 90, Math.max(1, Number(context.node.config.hours) || fallback));

const since = (hours: number) => new Date(Date.now() - hours * HOUR);

const kindOf = (context: NodeContext): HaConfigKind => {
  const kind = configText(context, 'kind') as HaConfigKind;
  return CONFIG_KINDS.includes(kind) ? kind : 'automation';
};

/** O Home Assistant escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.HOME_ASSISTANT,
    )
  ).filter(
    (account) => account.isActive && account.accessToken && account.baseUrl,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Home Assistant ligado. Liga-o em Apps ligadas → Home Assistant.',
    );
  }
  const chosen = configText(context, 'accountId');
  const account = chosen
    ? accounts.find((item) => item.id === chosen)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'O Home Assistant escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Home Assistant ligados: escolhe um no passo.`,
    );
  }
  return {
    account,
    client: createHomeAssistantClient(account.baseUrl!, account.accessToken!),
  };
}

type Runner = (
  client: HomeAssistantClient,
  context: NodeContext,
  accountId: string,
) => Promise<NodeResult>;

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

async function statesList(client: HomeAssistantClient, context: NodeContext) {
  const domain = field(context, 'domain').replace(/\.$/, '');
  const search = field(context, 'search').toLowerCase();
  const all = await client.states();
  const matching = all.filter(
    (state) =>
      (!domain || state.entity_id.startsWith(`${domain}.`)) &&
      (!search ||
        state.entity_id.toLowerCase().includes(search) ||
        nameOf(state).toLowerCase().includes(search)),
  );
  const entities = matching.slice(0, MAX_ITEMS).map((state) => ({
    entityId: state.entity_id,
    name: nameOf(state),
    state: state.state,
    lastChanged: state.last_changed,
  }));
  return done(
    {
      count: matching.length,
      entities,
      text: cut(
        entities
          .map((item) => `${item.name} (${item.entityId}): ${item.state}`)
          .join('\n'),
      ),
    },
    `${matching.length} de ${all.length} entidades`,
  );
}

async function stateGet(client: HomeAssistantClient, context: NodeContext) {
  const state = await client.state(required(context, 'entityId', 'a entidade'));
  return done(
    {
      entityId: state.entity_id,
      name: nameOf(state),
      state: state.state,
      attributes: state.attributes,
      lastChanged: state.last_changed,
    },
    `${nameOf(state)}: ${state.state}`,
  );
}

async function historyGet(client: HomeAssistantClient, context: NodeContext) {
  const ids = entityList(context);
  if (!ids.length) throw new Error('Falta a entidade (uma ou mais).');
  const hours = hoursOf(context, 24);
  const lists = await client.history(ids, since(hours), new Date());
  const points = lists.flatMap((list) => {
    const entityId = list[0]?.entity_id ?? '';
    return list.map((point) => ({
      entityId: point.entity_id ?? entityId,
      state: point.state,
      at: point.last_changed,
    }));
  });
  return done(
    {
      count: points.length,
      points: points.slice(-MAX_ITEMS),
      text: cut(
        points.map((p) => `${p.at} ${p.entityId}: ${p.state}`).join('\n'),
      ),
    },
    `${points.length} mudanças nas últimas ${hours} h`,
  );
}

async function logbookGet(client: HomeAssistantClient, context: NodeContext) {
  const hours = hoursOf(context, 24);
  const entries = await client.logbook(
    since(hours),
    new Date(),
    field(context, 'entityId') || undefined,
  );
  const items = entries.slice(-MAX_ITEMS).map((entry) => ({
    when: entry.when,
    name: entry.name ?? entry.entity_id ?? '',
    message: entry.message ?? entry.state ?? '',
    entityId: entry.entity_id ?? null,
  }));
  return done(
    {
      count: entries.length,
      entries: items,
      text: cut(
        items.map((e) => `${e.when} ${e.name} ${e.message}`).join('\n'),
      ),
    },
    `${entries.length} entradas nas últimas ${hours} h`,
  );
}

async function statisticsGet(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const ids = entityList(context);
  if (!ids.length)
    throw new Error('Falta a estatística (ex.: sensor.energia).');
  const hours = hoursOf(context, 24);
  const wanted = configText(context, 'period') as Period;
  const period = PERIODS.includes(wanted) ? wanted : 'hour';
  const result = await client.statistics(ids, since(hours), new Date(), period);
  const rows = Object.entries(result).flatMap(([id, list]) =>
    list.map((row) => ({
      statisticId: id,
      start: new Date(Number(row.start)).toISOString(),
      mean: row.mean ?? null,
      min: row.min ?? null,
      max: row.max ?? null,
      sum: row.sum ?? null,
      state: row.state ?? null,
      change: row.change ?? null,
    })),
  );
  return done(
    {
      count: rows.length,
      statistics: rows.slice(-MAX_ITEMS),
      text: cut(
        rows
          .map(
            (r) =>
              `${r.start} ${r.statisticId}: média ${r.mean ?? '-'}, mín ${r.min ?? '-'}, máx ${r.max ?? '-'}, soma ${r.sum ?? '-'}`,
          )
          .join('\n'),
      ),
    },
    `${rows.length} pontos (${period}) em ${Object.keys(result).length} estatística(s)`,
  );
}

async function templateRender(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const template = configText(context, 'template');
  if (!template.trim()) throw new Error('Falta o template.');
  const text = String(await client.renderTemplate(template));
  return done({ text: cut(text) }, cut(text.replace(/\s+/g, ' '), 200));
}

async function calendarEvents(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const entityId = required(context, 'entityId', 'o calendário');
  const days = Math.min(
    365,
    Math.max(1, Number(context.node.config.days) || 7),
  );
  const start = new Date();
  const end = new Date(start.getTime() + days * 24 * HOUR);
  const events = (await client.calendarEvents(entityId, start, end)).map(
    (event) => ({
      summary: event.summary,
      start: event.start.dateTime ?? event.start.date ?? '',
      end: event.end.dateTime ?? event.end.date ?? '',
      description: event.description ?? '',
      location: event.location ?? '',
    }),
  );
  return done(
    {
      count: events.length,
      events: events.slice(0, MAX_ITEMS),
      text: cut(events.map((e) => `${e.start} ${e.summary}`).join('\n')),
    },
    `${events.length} evento(s) nos próximos ${days} dias`,
  );
}

async function cameraSnapshot(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const entityId = required(context, 'entityId', 'a câmara');
  const image = await client.cameraImage(entityId);
  const tooBig = image.data.length > MAX_IMAGE_BYTES;
  return done(
    {
      entityId,
      contentType: image.contentType,
      bytes: image.data.length,
      image: tooBig
        ? null
        : `data:${image.contentType};base64,${image.data.toString('base64')}`,
    },
    `${Math.round(image.data.length / 1024)} KB${tooBig ? ' (grande demais para guardar)' : ''}`,
  );
}

async function servicesList(client: HomeAssistantClient, context: NodeContext) {
  const domain = field(context, 'domain');
  const all = await client.services();
  const services = all
    .filter((item) => !domain || item.domain === domain)
    .flatMap((item) =>
      Object.keys(item.services).map((name) => `${item.domain}.${name}`),
    );
  return done(
    {
      count: services.length,
      services: services.slice(0, MAX_ITEMS),
      text: cut(services.join('\n')),
    },
    `${services.length} serviços${domain ? ` em ${domain}` : ''}`,
  );
}

async function serviceCall(client: HomeAssistantClient, context: NodeContext) {
  const service = required(
    context,
    'service',
    'o serviço (ex.: light.turn_on)',
  );
  const [domain, name] = service.split('.');
  if (!domain || !name) {
    throw new Error('O serviço é domínio.serviço, ex.: light.turn_on.');
  }
  const data = jsonField(context, 'data', 'Os dados');
  const ids = entityList(context);
  if (ids.length) data.entity_id = ids.length === 1 ? ids[0] : ids;
  const response = await client.callService(
    domain,
    name,
    data,
    context.node.config.returnResponse === true,
  );
  const changed = Array.isArray(response)
    ? response.length
    : Array.isArray(
          (response as { changed_states?: unknown[] })?.changed_states,
        )
      ? (response as { changed_states: unknown[] }).changed_states.length
      : 0;
  return done(
    { response, changed },
    `${service}${ids.length ? ` em ${ids.join(', ')}` : ''}: ${changed} entidade(s) mudaram`,
  );
}

async function eventFire(client: HomeAssistantClient, context: NodeContext) {
  const eventType = required(context, 'eventType', 'o tipo de evento');
  const result = await client.fireEvent(
    eventType,
    jsonField(context, 'data', 'Os dados'),
  );
  return done({ message: result.message }, result.message);
}

async function configGet(client: HomeAssistantClient, context: NodeContext) {
  const kind = kindOf(context);
  const id = required(context, 'configId', 'o id');
  const config = await client.getConfig(kind, id);
  return done(
    { kind, id, config, text: json(config) },
    `${kind} ${id}: ${typeof config.alias === 'string' ? config.alias : 'lida'}`,
  );
}

async function configSave(client: HomeAssistantClient, context: NodeContext) {
  const kind = kindOf(context);
  const id = required(context, 'configId', 'o id');
  const result = await client.saveConfig(
    kind,
    id,
    jsonField(context, 'config', 'A configuração'),
  );
  return done({ kind, id, result: result.result }, `${kind} ${id} gravada`);
}

async function configDelete(client: HomeAssistantClient, context: NodeContext) {
  const kind = kindOf(context);
  const id = required(context, 'configId', 'o id');
  const result = await client.deleteConfig(kind, id);
  return done({ kind, id, result: result.result }, `${kind} ${id} apagada`);
}

async function configCheck(client: HomeAssistantClient) {
  const result = await client.checkConfig();
  return done(
    { valid: result.result === 'valid', errors: result.errors ?? '' },
    result.result === 'valid'
      ? 'configuração válida'
      : `inválida: ${cut(result.errors ?? '', 200)}`,
  );
}

async function registriesList(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const which = configText(context, 'which') || 'entities';
  const registries = await client.registries();
  const items =
    which === 'devices'
      ? registries.devices.map((device) => ({
          id: device.id,
          name: device.name_by_user ?? device.name ?? device.id,
          areaId: device.area_id ?? null,
          manufacturer: device.manufacturer ?? null,
          model: device.model ?? null,
        }))
      : which === 'areas'
        ? registries.areas.map((area) => ({
            id: area.area_id,
            name: area.name,
          }))
        : registries.entities.map((entry) => ({
            id: entry.entity_id,
            name: entry.name ?? entry.original_name ?? entry.entity_id,
            platform: entry.platform,
            areaId: entry.area_id ?? null,
            deviceId: entry.device_id ?? null,
            disabled: Boolean(entry.disabled_by),
          }));
  return done(
    {
      count: items.length,
      items: items.slice(0, MAX_ITEMS),
      text: cut(items.map((item) => `${item.name} (${item.id})`).join('\n')),
    },
    `${items.length} ${which === 'devices' ? 'dispositivos' : which === 'areas' ? 'áreas' : 'entidades'}`,
  );
}

async function entityUpdate(client: HomeAssistantClient, context: NodeContext) {
  const entityId = required(context, 'entityId', 'a entidade');
  const entry = await client.updateEntity(
    entityId,
    jsonField(context, 'changes', 'As mudanças'),
  );
  return done({ entity: entry }, `${entityId} mudada`);
}

async function deviceUpdate(client: HomeAssistantClient, context: NodeContext) {
  const deviceId = required(context, 'deviceId', 'o dispositivo');
  const device = await client.updateDevice(
    deviceId,
    jsonField(context, 'changes', 'As mudanças'),
  );
  return done(
    { device },
    `${device.name_by_user ?? device.name ?? deviceId} mudado`,
  );
}

async function dashboardGet(client: HomeAssistantClient, context: NodeContext) {
  const urlPath = field(context, 'urlPath') || null;
  const config = await client.dashboard(urlPath);
  const views = Array.isArray(config.views) ? config.views.length : 0;
  return done(
    { config, views, text: json(config) },
    `${urlPath ?? 'dashboard principal'}: ${views} vista(s)`,
  );
}

async function infoGet(client: HomeAssistantClient) {
  const config = await client.config();
  return done(
    {
      version: config.version,
      name: config.location_name ?? '',
      timeZone: config.time_zone ?? '',
      components: config.components?.length ?? 0,
      text: json(config),
    },
    `${config.location_name ?? 'Home Assistant'} ${config.version}`,
  );
}

async function userCurrent(client: HomeAssistantClient) {
  const user = await client.currentUser();
  return done(
    { name: user.name, isAdmin: user.is_admin, isOwner: user.is_owner },
    `${user.name}${user.is_admin ? ' (admin)' : ''}`,
  );
}

async function systemLogList(client: HomeAssistantClient) {
  const entries = await client.systemLog();
  const items = entries.slice(0, MAX_ITEMS).map((entry) => ({
    level: entry.level,
    name: entry.name,
    message: entry.message.join(' · '),
    source: entry.source.join(':'),
    count: entry.count,
    at: new Date(entry.timestamp * 1000).toISOString(),
  }));
  return done(
    {
      count: entries.length,
      entries: items,
      errors: items.filter((item) => item.level === 'ERROR').length,
      text: cut(
        items.map((i) => `[${i.level}] ${i.name}: ${i.message}`).join('\n'),
      ),
    },
    `${entries.length} entradas no registo`,
  );
}

/** O registo do Core: o /api/error_log nos HA antigos, o do Supervisor nos novos (sem ele). */
async function errorLogGet(client: HomeAssistantClient) {
  const text = await client
    .supervisorLogs('/core/logs', LOG_LINES)
    .catch(() => client.errorLog().then(String));
  const tail = text.slice(-MAX_TEXT);
  return done(
    { text: tail, lines: text.split('\n').length },
    `${text.split('\n').length} linhas`,
  );
}

const groupsOf = (context: NodeContext) => {
  const chosen = configList(context, 'groups').filter((group) =>
    GROUPS.includes(group as HaUpdateGroup),
  ) as HaUpdateGroup[];
  return chosen.length ? chosen : GROUPS;
};

async function updatesList(client: HomeAssistantClient, context: NodeContext) {
  const groups = groupsOf(context);
  const [states, registries] = await Promise.all([
    client.states(),
    client.registries(),
  ]);
  const items = haUpdates(states, registries.entities).filter((item) =>
    groups.includes(item.group),
  );
  // As que o HA não instala (só informam) não contam: não se abrem para estudo.
  const pending = items.filter((item) => item.pending && item.installable);
  return done(
    {
      count: items.length,
      pending: pending.length,
      updates: pending.map((item) => ({
        entityId: item.entityId,
        group: item.group,
        title: item.title,
        installed: item.installed,
        latest: item.latest,
      })),
      text: pending
        .map((item) => `${item.title}: ${item.installed} → ${item.latest}`)
        .join('\n'),
    },
    pending.length
      ? `${pending.length} com versão nova: ${pending.map((item) => item.title).join(', ')}`
      : `${items.length} vistas, nenhuma com versão nova`,
  );
}

/** As versões novas destas partes vão para Espera por estudo (como no Proxmox). */
async function updatesOpen(
  _client: HomeAssistantClient,
  context: NodeContext,
  accountId: string,
) {
  const groups = groupsOf(context);
  const parts = [...(groups.includes('system') ? ['app'] : []), ...groups];
  await context.deps.connected.runUpdatesCronJob(
    accountId,
    context.userId,
    'app',
    { board: false, projectId: null },
  );
  await context.deps.connected.runUpdatesCronJob(
    accountId,
    context.userId,
    'components',
    { board: false, projectId: null },
  );
  const opened = await context.deps.updateFlow.openAvailable(
    context.userId,
    { target: 'apps', serverIds: [], accountIds: [accountId], parts },
    `pelo workflow «${context.workflow.name}»`,
  );
  const labels = opened.map(
    (update) => `${updateLabel(update)} ${update.toVersion}`,
  );
  return done(
    {
      opened: opened.length,
      tasks: opened.map((update) => update.boardTaskKey).filter(Boolean),
      updates: labels,
    },
    opened.length
      ? `${opened.length} em Espera por estudo: ${labels.join('; ')}`
      : 'nada de novo por abrir',
  );
}

interface Addon {
  slug: string;
  name: string;
  version?: string;
  version_latest?: string;
  update_available?: boolean;
  state?: string;
}

async function addonsList(client: HomeAssistantClient) {
  const result = await client.supervisor<{ addons: Addon[] }>('/addons');
  const addons = result.addons.map((addon) => ({
    slug: addon.slug,
    name: addon.name,
    version: addon.version ?? null,
    latest: addon.version_latest ?? null,
    updateAvailable: Boolean(addon.update_available),
    state: addon.state ?? null,
  }));
  return done(
    {
      count: addons.length,
      addons,
      text: addons
        .map(
          (a) =>
            `${a.name} (${a.slug}) ${a.version ?? ''}${a.updateAvailable ? ` → ${a.latest}` : ''} · ${a.state ?? ''}`,
        )
        .join('\n'),
    },
    `${addons.length} apps, ${addons.filter((a) => a.updateAvailable).length} com versão nova`,
  );
}

const slugOf = (context: NodeContext) =>
  encodeURIComponent(
    required(context, 'slug', 'a app (slug, ex.: core_mosquitto)'),
  );

async function addonInfo(client: HomeAssistantClient, context: NodeContext) {
  const info = await client.supervisor<Addon & Record<string, unknown>>(
    `/addons/${slugOf(context)}/info`,
  );
  return done(
    {
      name: info.name,
      version: info.version ?? null,
      latest: info.version_latest ?? null,
      state: info.state ?? null,
      updateAvailable: Boolean(info.update_available),
      text: json(info),
    },
    `${info.name} ${info.version ?? ''} · ${info.state ?? ''}`,
  );
}

async function addonLogs(client: HomeAssistantClient, context: NodeContext) {
  const text = await client.supervisorLogs(
    `/addons/${slugOf(context)}/logs`,
    LOG_LINES,
  );
  return done(
    { text: text.slice(-MAX_TEXT) },
    `${text.split('\n').length} linhas`,
  );
}

async function hostInfo(client: HomeAssistantClient) {
  const info = await client.supervisor<{
    hostname?: string;
    operating_system?: string;
    disk_total?: number;
    disk_used?: number;
    disk_free?: number;
  }>('/host/info');
  return done(
    {
      hostname: info.hostname ?? '',
      os: info.operating_system ?? '',
      diskTotal: info.disk_total ?? null,
      diskUsed: info.disk_used ?? null,
      diskFree: info.disk_free ?? null,
      text: json(info),
    },
    `${info.hostname ?? ''} · ${info.operating_system ?? ''}`,
  );
}

async function backupsList(client: HomeAssistantClient) {
  const info = await client.backups();
  const backups = info.backups
    .map((backup) => ({
      backupId: backup.backup_id,
      name: backup.name,
      date: backup.date,
      agents: Object.keys(backup.agents ?? {}),
      sizeMb: Math.round(
        Math.max(
          0,
          ...Object.values(backup.agents ?? {}).map((agent) => agent.size ?? 0),
        ) /
          1024 /
          1024,
      ),
      automatic: Boolean(backup.with_automatic_settings),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return done(
    {
      count: backups.length,
      backups,
      latest: backups[0] ?? null,
      lastAutomatic: info.last_completed_automatic_backup ?? null,
      nextAutomatic: info.next_automatic_backup ?? null,
      text: backups
        .map(
          (b) =>
            `${b.date} ${b.name} (${b.sizeMb} MB) · ${b.agents.join(', ')}`,
        )
        .join('\n'),
    },
    `${backups.length} backups${backups[0] ? `, o último de ${backups[0].date}` : ''}`,
  );
}

async function backupAgentsList(client: HomeAssistantClient) {
  const agents = await client.backupAgents();
  return done(
    {
      count: agents.length,
      agents: agents.map((agent) => ({
        id: agent.agent_id,
        name: agent.name ?? agent.agent_id,
      })),
      text: agents.map((agent) => agent.agent_id).join('\n'),
    },
    `${agents.length} sítio(s): ${agents.map((agent) => agent.agent_id).join(', ')}`,
  );
}

async function backupGenerate(client: HomeAssistantClient) {
  const result = await client.generateBackup();
  return done(
    { jobId: result.backup_job_id ?? null },
    'backup começado (com as definições automáticas do HA)',
  );
}

async function backupDelete(client: HomeAssistantClient, context: NodeContext) {
  const backupId = required(context, 'backupId', 'o backup');
  const result = await client.deleteBackup(backupId);
  const errors = Object.entries(result.agent_errors ?? {});
  return done(
    { deleted: !errors.length, errors: Object.fromEntries(errors) },
    errors.length
      ? `apagado com erros: ${errors.map(([agent, error]) => `${agent} ${error}`).join('; ')}`
      : `backup ${backupId} apagado`,
  );
}

async function backupRestore(
  client: HomeAssistantClient,
  context: NodeContext,
) {
  const backupId = required(context, 'backupId', 'o backup');
  const agentId = required(context, 'agentId', 'o sítio do backup (agente)');
  await client.restoreBackup(backupId, agentId);
  return done(
    { started: true, backupId },
    `a repor o backup ${backupId}: o Home Assistant reinicia`,
  );
}

const RUNNERS: Record<HaOperation, Runner> = {
  'states.list': statesList,
  'state.get': stateGet,
  'history.get': historyGet,
  'logbook.get': logbookGet,
  'statistics.get': statisticsGet,
  'template.render': templateRender,
  'calendar.events': calendarEvents,
  'camera.snapshot': cameraSnapshot,
  'services.list': servicesList,
  'service.call': serviceCall,
  'event.fire': eventFire,
  'config.get': configGet,
  'config.save': configSave,
  'config.delete': configDelete,
  'config.check': (client) => configCheck(client),
  'registries.list': registriesList,
  'entity.update': entityUpdate,
  'device.update': deviceUpdate,
  'dashboard.get': dashboardGet,
  'info.get': (client) => infoGet(client),
  'user.current': (client) => userCurrent(client),
  'systemLog.list': (client) => systemLogList(client),
  'errorLog.get': (client) => errorLogGet(client),
  'updates.list': updatesList,
  'updates.open': updatesOpen,
  'addons.list': (client) => addonsList(client),
  'addon.info': addonInfo,
  'addon.logs': addonLogs,
  'host.info': (client) => hostInfo(client),
  'backups.list': (client) => backupsList(client),
  'backupAgents.list': (client) => backupAgentsList(client),
  'backup.generate': (client) => backupGenerate(client),
  'backup.delete': backupDelete,
  'backup.restore': backupRestore,
};

/** "Home Assistant": a operação escolhida na conta escolhida. */
export const runHomeAssistant: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'states.list';
  if (!haOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Home Assistant ("${operation}" não existe).`,
    );
  }
  const { account, client } = await target(context);
  return RUNNERS[operation as HaOperation](client, context, account.id);
};
