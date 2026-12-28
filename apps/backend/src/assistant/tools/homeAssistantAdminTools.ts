import { HomeAssistantTarget } from './homeAssistantTools';
import { lisbonStamp } from 'src/utils/lisbonTime';

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const json = (value: unknown, max = 8000) => {
  const text = JSON.stringify(value, null, 2) ?? 'null';
  return text.length > max ? `${text.slice(0, max)}\n… (cortado)` : text;
};

const failure = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Só os campos que vieram (vazio passa a null: volta ao de origem). */
const defined = (fields: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [
        key,
        typeof value === 'string' && !value.trim() ? null : value,
      ]),
  );

/** Guarda a configuração antes de a mudar (num registo dos Documentos); devolve o id do registo. */
export type KeepCopy = (title: string, config: unknown) => Promise<string>;

// ── Dashboards ──────────────────────────────────────────────────────────

interface HaDashboard {
  id: string;
  url_path: string;
  title: string;
  icon?: string | null;
  show_in_sidebar: boolean;
  require_admin: boolean;
  mode: string;
}

interface HaResource {
  id: string;
  type: string;
  url: string;
}

const dashboardName = (urlPath: string | null) =>
  urlPath ? `dashboard ${urlPath}` : 'dashboard principal';

export async function listDashboards(
  target: HomeAssistantTarget,
): Promise<string> {
  const [dashboards, resources] = await Promise.all([
    target.client.command<HaDashboard[]>('lovelace/dashboards/list'),
    target.client
      .command<HaResource[]>('lovelace/resources')
      .catch(() => [] as HaResource[]),
  ]);
  return [
    'Principal (url_path vazio): a "Visão geral".',
    ...dashboards.map(
      (dashboard) =>
        `${dashboard.title} [url_path ${dashboard.url_path}, id ${dashboard.id}] modo ${dashboard.mode}` +
        `${dashboard.icon ? `, ${dashboard.icon}` : ''}${dashboard.show_in_sidebar ? '' : ', fora da barra lateral'}${dashboard.require_admin ? ', só admin' : ''}`,
    ),
    resources.length
      ? `Recursos (cartões e módulos carregados nos dashboards):\n${resources
          .map(
            (resource) =>
              `· ${resource.url} [${resource.type}, id ${resource.id}]`,
          )
          .join('\n')}`
      : 'Sem recursos (cartões personalizados) carregados.',
  ].join('\n');
}

export async function getDashboard(
  target: HomeAssistantTarget,
  input: { url_path?: string },
): Promise<string> {
  const urlPath = input.url_path?.trim() || null;
  try {
    return json(await target.client.dashboard(urlPath), 30000);
  } catch (error) {
    return `O ${dashboardName(urlPath)} não tem configuração gravada (é o automático, que o HA gera sozinho) ou não existe: ${failure(error)}. Ao gravar com ha_save_dashboard passa a ter.`;
  }
}

export async function saveDashboard(
  target: HomeAssistantTarget,
  input: { url_path?: string; config: Record<string, unknown> },
  keepCopy: KeepCopy,
): Promise<string> {
  const urlPath = input.url_path?.trim() || null;
  const config = input.config;
  if (
    !config ||
    typeof config !== 'object' ||
    (!Array.isArray(config.views) && !config.strategy)
  ) {
    return 'A configuração tem de ter "views": [...] (ou uma "strategy"), no formato do editor de configuração bruta, em JSON.';
  }
  const previous = await target.client.dashboard(urlPath).catch(() => null);
  const copy = previous
    ? await keepCopy(
        `Cópia · Home Assistant · ${dashboardName(urlPath)}`,
        previous,
      )
    : null;
  await target.client.command('lovelace/config/save', {
    url_path: urlPath,
    config,
  });
  const views = Array.isArray(config.views) ? config.views.length : 0;
  return [
    `O ${dashboardName(urlPath)} ficou gravado${views ? ` (${views} vista(s))` : ''}. Quem o tiver aberto vê a mudança ao recarregar.`,
    copy
      ? `A versão anterior ficou no registo ${copy} (Documentos → Registos): para desfazer, lê-a e grava-a de volta.`
      : 'Antes não tinha configuração gravada (era o automático).',
  ].join('\n');
}

const findDashboard = (dashboards: HaDashboard[], wanted: string) =>
  dashboards.find(
    (dashboard) =>
      dashboard.id === wanted ||
      dashboard.url_path === wanted ||
      normalize(dashboard.title) === normalize(wanted),
  );

export async function manageDashboard(
  target: HomeAssistantTarget,
  input: {
    action: 'create' | 'update' | 'delete' | 'add_resource' | 'remove_resource';
    dashboard?: string;
    url_path?: string;
    title?: string;
    icon?: string;
    show_in_sidebar?: boolean;
    require_admin?: boolean;
    resource_url?: string;
    resource_type?: 'module' | 'js' | 'css';
    resource_id?: string;
  },
  keepCopy: KeepCopy,
): Promise<string> {
  const client = target.client;
  if (input.action === 'add_resource') {
    const url = input.resource_url?.trim();
    if (!url) return 'Falta o resource_url (ex.: /hacsfiles/cartao/cartao.js).';
    const resource = await client.command<HaResource>(
      'lovelace/resources/create',
      { res_type: input.resource_type ?? 'module', url },
    );
    return `Recurso carregado: ${resource.url} [${resource.type}, id ${resource.id}].`;
  }
  if (input.action === 'remove_resource') {
    const id = input.resource_id?.trim();
    if (!id) return 'Falta o resource_id (vê-o em ha_list_dashboards).';
    await client.command('lovelace/resources/delete', { resource_id: id });
    return `Recurso ${id} retirado. Os cartões que o usavam deixam de aparecer.`;
  }
  if (input.action === 'create') {
    const urlPath = input.url_path?.trim().toLowerCase() ?? '';
    if (!urlPath.includes('-') || !/^[a-z0-9-]+$/.test(urlPath)) {
      return 'O url_path tem de ter um hífen e só letras minúsculas, números e hífenes (ex.: "casa-tablet").';
    }
    if (!input.title?.trim()) return 'Falta o title do dashboard.';
    const created = await client.command<HaDashboard>(
      'lovelace/dashboards/create',
      {
        url_path: urlPath,
        title: input.title.trim(),
        mode: 'storage',
        show_in_sidebar: input.show_in_sidebar ?? true,
        require_admin: input.require_admin ?? false,
        ...(input.icon?.trim() ? { icon: input.icon.trim() } : {}),
      },
    );
    return `Dashboard criado: ${created.title} [url_path ${created.url_path}, id ${created.id}]. Está vazio (automático): grava-lhe as vistas com ha_save_dashboard.`;
  }

  const wanted = input.dashboard?.trim() || input.url_path?.trim();
  if (!wanted) return 'Diz qual o dashboard (id, url_path ou título).';
  const dashboards = await client.command<HaDashboard[]>(
    'lovelace/dashboards/list',
  );
  const dashboard = findDashboard(dashboards, wanted);
  if (!dashboard) {
    return `Não há o dashboard "${wanted}". Existem: ${dashboards.map((item) => `${item.title} (${item.url_path})`).join(', ') || 'só o principal'}.`;
  }
  if (input.action === 'update') {
    const changes = defined({
      title: input.title,
      icon: input.icon,
      show_in_sidebar: input.show_in_sidebar,
      require_admin: input.require_admin,
    });
    if (!Object.keys(changes).length) return 'Não pediste nenhuma alteração.';
    const updated = await client.command<HaDashboard>(
      'lovelace/dashboards/update',
      { dashboard_id: dashboard.id, ...changes },
    );
    return `Dashboard ${updated.url_path} atualizado: ${updated.title}${updated.show_in_sidebar ? '' : ', fora da barra lateral'}${updated.require_admin ? ', só admin' : ''}.`;
  }
  const previous = await client.dashboard(dashboard.url_path).catch(() => null);
  const copy = previous
    ? await keepCopy(
        `Cópia · Home Assistant · ${dashboardName(dashboard.url_path)}`,
        previous,
      )
    : null;
  await client.command('lovelace/dashboards/delete', {
    dashboard_id: dashboard.id,
  });
  return `Dashboard ${dashboard.title} (${dashboard.url_path}) apagado.${copy ? ` A configuração ficou no registo ${copy}.` : ''}`;
}

// ── Registos: áreas, pisos, etiquetas, dispositivos e integrações ───────

interface HaFloor {
  floor_id: string;
  name: string;
  level?: number | null;
  icon?: string | null;
}

interface HaLabel {
  label_id: string;
  name: string;
  color?: string | null;
  icon?: string | null;
  description?: string | null;
}

interface HaConfigEntry {
  entry_id: string;
  domain: string;
  title: string;
  state: string;
  disabled_by: string | null;
  source?: string;
  reason?: string | null;
}

const matches = (
  search: string | undefined,
  ...texts: (string | null | undefined)[]
) =>
  !search?.trim() ||
  normalize(texts.filter(Boolean).join(' ')).includes(normalize(search));

export async function listRegistry(
  target: HomeAssistantTarget,
  input: {
    kind: 'areas' | 'floors' | 'labels' | 'devices' | 'integrations';
    search?: string;
  },
): Promise<string> {
  const client = target.client;
  if (input.kind === 'floors') {
    const floors = await client.command<HaFloor[]>(
      'config/floor_registry/list',
    );
    return (
      floors
        .filter((floor) => matches(input.search, floor.name, floor.floor_id))
        .map(
          (floor) =>
            `${floor.name} [${floor.floor_id}]${floor.level !== null && floor.level !== undefined ? ` nível ${floor.level}` : ''}${floor.icon ? `, ${floor.icon}` : ''}`,
        )
        .join('\n') || 'Sem pisos.'
    );
  }
  if (input.kind === 'labels') {
    const labels = await client.command<HaLabel[]>(
      'config/label_registry/list',
    );
    return (
      labels
        .filter((label) => matches(input.search, label.name, label.label_id))
        .map(
          (label) =>
            `${label.name} [${label.label_id}]${label.color ? `, cor ${label.color}` : ''}${label.icon ? `, ${label.icon}` : ''}${label.description ? ` — ${label.description}` : ''}`,
        )
        .join('\n') || 'Sem etiquetas.'
    );
  }
  if (input.kind === 'integrations') {
    const entries = await client.command<HaConfigEntry[]>('config_entries/get');
    return (
      entries
        .filter((entry) => matches(input.search, entry.title, entry.domain))
        .map(
          (entry) =>
            `${entry.title} [${entry.domain}, entry_id ${entry.entry_id}] ${entry.state}${entry.disabled_by ? `, desativada (${entry.disabled_by})` : ''}${entry.reason ? ` — ${entry.reason}` : ''}`,
        )
        .join('\n') || 'Nenhuma integração corresponde.'
    );
  }
  const { areas, devices } = await client.registries();
  if (input.kind === 'areas') {
    return (
      areas
        .filter((area) => matches(input.search, area.name, area.area_id))
        .map(
          (area) =>
            `${area.name} [${area.area_id}]${area.floor_id ? `, piso ${area.floor_id}` : ''}`,
        )
        .join('\n') || 'Sem áreas.'
    );
  }
  const areaName = new Map(areas.map((area) => [area.area_id, area.name]));
  const found = devices.filter((device) =>
    matches(
      input.search,
      device.name_by_user,
      device.name,
      device.manufacturer,
      device.model,
    ),
  );
  return (
    found
      .slice(0, 200)
      .map(
        (device) =>
          `${device.name_by_user ?? device.name ?? '?'} [${device.id}]` +
          `${device.manufacturer ? `, ${device.manufacturer}` : ''}${device.model ? ` ${device.model}` : ''}` +
          `${device.area_id ? `, área ${areaName.get(device.area_id) ?? device.area_id}` : ''}${device.disabled_by ? ', desativado' : ''}`,
      )
      .join('\n') +
      (found.length > 200
        ? `\n… e mais ${found.length - 200}. Usa o search.`
        : '') || 'Nenhum dispositivo corresponde.'
  );
}

const REGISTRY = {
  area: { type: 'area_registry', idField: 'area_id' },
  floor: { type: 'floor_registry', idField: 'floor_id' },
  label: { type: 'label_registry', idField: 'label_id' },
} as const;

export async function manageRegistry(
  target: HomeAssistantTarget,
  input: {
    kind: 'area' | 'floor' | 'label';
    action: 'create' | 'update' | 'delete';
    id?: string;
    name?: string;
    icon?: string;
    floor?: string;
    level?: number;
    color?: string;
    description?: string;
    aliases?: string[];
  },
): Promise<string> {
  const client = target.client;
  const registry = REGISTRY[input.kind];
  if (!registry) return 'kind tem de ser area, floor ou label.';
  const list = await client.command<Record<string, unknown>[]>(
    `config/${registry.type}/list`,
  );
  const idOf = (item: Record<string, unknown>) =>
    String(item[registry.idField]);
  const existing = input.id?.trim()
    ? list.find(
        (item) =>
          idOf(item) === input.id!.trim() ||
          normalize(String(item.name)) === normalize(input.id!),
      )
    : undefined;
  if (input.action !== 'create' && !existing) {
    return `Não há ${input.kind} "${input.id ?? ''}". Existem: ${list.map((item) => `${String(item.name)} [${idOf(item)}]`).join(', ') || 'nenhum'}.`;
  }

  let floorId: string | null | undefined;
  if (input.kind === 'area' && input.floor !== undefined) {
    if (!input.floor.trim()) floorId = null;
    else {
      const floors = await client.command<HaFloor[]>(
        'config/floor_registry/list',
      );
      const floor = floors.find(
        (item) =>
          item.floor_id === input.floor!.trim() ||
          normalize(item.name) === normalize(input.floor!),
      );
      if (!floor) {
        return `Não há o piso "${input.floor}". Existem: ${floors.map((item) => item.name).join(', ') || 'nenhum'} (cria-o primeiro).`;
      }
      floorId = floor.floor_id;
    }
  }

  if (input.action === 'delete') {
    await client.command(`config/${registry.type}/delete`, {
      [registry.idField]: idOf(existing!),
    });
    return `${input.kind} ${String(existing!.name)} [${idOf(existing!)}] apagado.`;
  }

  const fields = defined({
    name: input.name?.trim() || undefined,
    icon: input.icon,
    aliases: input.aliases,
    ...(input.kind === 'area' ? { floor_id: floorId } : {}),
    ...(input.kind === 'floor' ? { level: input.level } : {}),
    ...(input.kind === 'label'
      ? { color: input.color, description: input.description }
      : {}),
  });
  if (input.action === 'create') {
    if (!fields.name) return 'Falta o name.';
    const created = await client.command<Record<string, unknown>>(
      `config/${registry.type}/create`,
      fields,
    );
    return `${input.kind} criado: ${String(created.name)} [${idOf(created)}].`;
  }
  if (!Object.keys(fields).length) return 'Não pediste nenhuma alteração.';
  const updated = await client.command<Record<string, unknown>>(
    `config/${registry.type}/update`,
    { [registry.idField]: idOf(existing!), ...fields },
  );
  return `${input.kind} ${String(updated.name)} [${idOf(updated)}] atualizado.`;
}

export async function updateDevice(
  target: HomeAssistantTarget,
  input: {
    device: string;
    name?: string;
    area?: string;
    enabled?: boolean;
    labels?: string[];
  },
): Promise<string> {
  const client = target.client;
  const { areas, devices } = await client.registries();
  const wanted = input.device.trim();
  const found = devices.filter(
    (device) =>
      device.id === wanted ||
      normalize(device.name_by_user ?? device.name ?? '') === normalize(wanted),
  );
  if (found.length !== 1) {
    return found.length
      ? `Há ${found.length} dispositivos com esse nome: ${found.map((device) => device.id).join(', ')}. Usa o id.`
      : `Não há o dispositivo "${wanted}". Procura-o com ha_list_registry (kind devices).`;
  }
  const changes: Record<string, unknown> = {};
  if (input.name !== undefined)
    changes.name_by_user = input.name.trim() || null;
  if (input.enabled !== undefined) {
    changes.disabled_by = input.enabled ? null : 'user';
  }
  if (input.area !== undefined) {
    if (!input.area.trim()) changes.area_id = null;
    else {
      const area = areas.find(
        (item) =>
          item.area_id === input.area!.trim() ||
          normalize(item.name) === normalize(input.area!),
      );
      if (!area) {
        return `Não há a área "${input.area}". Existem: ${areas.map((item) => item.name).join(', ')}.`;
      }
      changes.area_id = area.area_id;
    }
  }
  if (input.labels !== undefined) {
    const labels = await client.command<HaLabel[]>(
      'config/label_registry/list',
    );
    const ids: string[] = [];
    for (const wantedLabel of input.labels) {
      const label = labels.find(
        (item) =>
          item.label_id === wantedLabel.trim() ||
          normalize(item.name) === normalize(wantedLabel),
      );
      if (!label) {
        return `Não há a etiqueta "${wantedLabel}" (cria-a com ha_manage_registry).`;
      }
      ids.push(label.label_id);
    }
    changes.labels = ids;
  }
  if (!Object.keys(changes).length) return 'Não pediste nenhuma alteração.';
  const device = await client.updateDevice(found[0].id, changes);
  return `Dispositivo ${device.name_by_user ?? device.name ?? device.id} atualizado${device.area_id ? `, área ${areas.find((area) => area.area_id === device.area_id)?.name ?? device.area_id}` : ''}${device.disabled_by ? ', desativado' : ''}.`;
}

// ── Helpers (input_boolean, contadores, temporizadores…) ────────────────

export const HELPER_DOMAINS = [
  'input_boolean',
  'input_number',
  'input_text',
  'input_select',
  'input_datetime',
  'input_button',
  'counter',
  'timer',
  'schedule',
] as const;

type HelperDomain = (typeof HELPER_DOMAINS)[number];

const isHelper = (domain: string): domain is HelperDomain =>
  (HELPER_DOMAINS as readonly string[]).includes(domain);

export async function listHelpers(
  target: HomeAssistantTarget,
  input: { domain?: string },
): Promise<string> {
  const domain = input.domain?.trim();
  if (domain) {
    if (!isHelper(domain)) {
      return `Helpers destes domínios: ${HELPER_DOMAINS.join(', ')}. Os outros (template, utility_meter, derivative…) são integrações: cria-os com ha_config_flow.`;
    }
    const items = await target.client.command<unknown[]>(`${domain}/list`);
    return items.length ? json(items, 12000) : `Sem helpers ${domain}.`;
  }
  const lists = await Promise.all(
    HELPER_DOMAINS.map((helper) =>
      target.client
        .command<{ id: string; name?: string }[]>(`${helper}/list`)
        .then((items) => ({ helper, items }))
        .catch(() => ({
          helper,
          items: [] as { id: string; name?: string }[],
        })),
    ),
  );
  const lines = lists
    .filter((list) => list.items.length)
    .map(
      (list) =>
        `${list.helper} (${list.items.length}): ${list.items.map((item) => `${item.name ?? item.id} [${item.id}]`).join(', ')}`,
    );
  return lines.length
    ? `${lines.join('\n')}\nSó os criados pela interface; os do YAML não aparecem aqui.`
    : 'Sem helpers criados pela interface.';
}

export async function manageHelper(
  target: HomeAssistantTarget,
  input: {
    domain: string;
    action: 'create' | 'update' | 'delete';
    id?: string;
    config?: Record<string, unknown>;
  },
): Promise<string> {
  const domain = input.domain?.trim();
  if (!isHelper(domain)) {
    return `domain tem de ser um destes: ${HELPER_DOMAINS.join(', ')}.`;
  }
  const idField = `${domain}_id`;
  if (input.action === 'create') {
    if (!input.config?.name) return 'Falta o config com pelo menos o "name".';
    const created = await target.client.command<{ id: string; name: string }>(
      `${domain}/create`,
      input.config,
    );
    return `Helper criado: ${created.name} [${created.id}] → entidade ${domain}.${created.id}.\n${json(created, 3000)}`;
  }
  const id = input.id?.trim();
  if (!id) return 'Falta o id do helper (vê-o em ha_list_helpers).';
  if (input.action === 'delete') {
    await target.client.command(`${domain}/delete`, { [idField]: id });
    return `Helper ${domain}.${id} apagado. As automações que o usavam deixam de o encontrar.`;
  }
  if (!input.config || !Object.keys(input.config).length) {
    return 'Falta o config com o que muda.';
  }
  const updated = await target.client.command<unknown>(`${domain}/update`, {
    [idField]: id,
    ...input.config,
  });
  return `Helper ${domain}.${id} atualizado.\n${json(updated, 3000)}`;
}

// ── Integrações e fluxos de configuração ────────────────────────────────

async function findEntry(target: HomeAssistantTarget, wanted: string) {
  const entries =
    await target.client.command<HaConfigEntry[]>('config_entries/get');
  const found = entries.filter(
    (entry) =>
      entry.entry_id === wanted.trim() ||
      normalize(entry.title) === normalize(wanted),
  );
  return found.length === 1
    ? found[0]
    : found.length
      ? `Há ${found.length} integrações com esse título: ${found.map((entry) => `${entry.domain} ${entry.entry_id}`).join(', ')}. Usa o entry_id.`
      : `Não há a integração "${wanted}". Procura-a com ha_list_registry (kind integrations).`;
}

export async function manageIntegration(
  target: HomeAssistantTarget,
  input: {
    action: 'reload' | 'enable' | 'disable' | 'delete';
    entry: string;
  },
): Promise<string> {
  const entry = await findEntry(target, input.entry ?? '');
  if (typeof entry === 'string') return entry;
  const name = `${entry.title} (${entry.domain})`;
  const path = `/config/config_entries/entry/${encodeURIComponent(entry.entry_id)}`;
  if (input.action === 'reload') {
    await target.client.rest('post', `${path}/reload`);
    return `${name} recarregada.`;
  }
  if (input.action === 'delete') {
    const result = await target.client.rest<{ require_restart?: boolean }>(
      'delete',
      path,
    );
    return `${name} removida, com as entidades e os dispositivos dela.${result?.require_restart ? ' Precisa de reiniciar o Home Assistant.' : ''}`;
  }
  const result = await target.client.command<{ require_restart?: boolean }>(
    'config_entries/disable',
    {
      entry_id: entry.entry_id,
      disabled_by: input.action === 'disable' ? 'user' : null,
    },
  );
  return `${name} ${input.action === 'disable' ? 'desativada' : 'ativada'}.${result?.require_restart ? ' Precisa de reiniciar o Home Assistant.' : ''}`;
}

interface HaFlowResult {
  type: string;
  flow_id?: string;
  handler?: string;
  step_id?: string;
  data_schema?: unknown[];
  errors?: Record<string, string> | null;
  description_placeholders?: Record<string, string> | null;
  menu_options?: unknown;
  reason?: string;
  title?: string;
  result?: { entry_id?: string; title?: string } | string;
}

const describeFlow = (result: HaFlowResult) => {
  if (result.type === 'create_entry') {
    return `Ficou criado: ${result.title ?? ''}${typeof result.result === 'object' && result.result?.entry_id ? ` (entry_id ${result.result.entry_id})` : ''}.`;
  }
  if (result.type === 'abort') {
    return `O Home Assistant parou o fluxo: ${result.reason ?? 'sem motivo'}.`;
  }
  return [
    `Fluxo ${result.flow_id} (${result.handler ?? ''}), passo ${result.step_id ?? '?'} — ${result.type}.`,
    result.errors && Object.keys(result.errors).length
      ? `Erros: ${json(result.errors, 1000)}`
      : '',
    result.menu_options
      ? `Escolhe uma: ${json(result.menu_options, 1500)} (manda {"next_step_id": "<opção>"}).`
      : '',
    result.data_schema?.length
      ? `Campos a preencher (manda-os em user_input no passo seguinte):\n${json(result.data_schema, 5000)}`
      : '',
    result.description_placeholders
      ? `Notas: ${json(result.description_placeholders, 1000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
};

export async function configFlow(
  target: HomeAssistantTarget,
  input: {
    action: 'start' | 'step' | 'abort';
    flow?: 'config' | 'options';
    handler?: string;
    flow_id?: string;
    user_input?: Record<string, unknown>;
  },
): Promise<string> {
  const base =
    input.flow === 'options'
      ? '/config/config_entries/options/flow'
      : '/config/config_entries/flow';
  if (input.action === 'start') {
    let handler = input.handler?.trim();
    if (!handler) {
      return input.flow === 'options'
        ? 'Falta o handler: o entry_id da integração a afinar.'
        : 'Falta o handler: o domínio da integração (ex.: "met", "mqtt", "template").';
    }
    if (input.flow === 'options') {
      const entry = await findEntry(target, handler);
      if (typeof entry === 'string') return entry;
      handler = entry.entry_id;
    }
    const result = await target.client.rest<HaFlowResult>('post', base, {
      handler,
      show_advanced_options: true,
    });
    return describeFlow(result);
  }
  const flowId = input.flow_id?.trim();
  if (!flowId) return 'Falta o flow_id (vem da resposta do start).';
  if (input.action === 'abort') {
    await target.client.rest('delete', `${base}/${encodeURIComponent(flowId)}`);
    return `Fluxo ${flowId} cancelado.`;
  }
  const result = await target.client.rest<HaFlowResult>(
    'post',
    `${base}/${encodeURIComponent(flowId)}`,
    input.user_input ?? {},
  );
  return describeFlow(result);
}

// ── HACS ────────────────────────────────────────────────────────────────

interface HacsRepository {
  id: string;
  name: string;
  full_name: string;
  category: string;
  installed: boolean;
  installed_version?: string | null;
  available_version?: string | null;
  description?: string | null;
  stars?: number;
  pending_upgrade?: boolean;
}

const hacsMissing = (error: unknown) =>
  /hacs\//.test(failure(error)) && /não conhece/.test(failure(error))
    ? 'O HACS não está instalado neste Home Assistant (ou é antigo demais).'
    : null;

async function hacsRepositories(
  target: HomeAssistantTarget,
  category?: string,
): Promise<HacsRepository[] | string> {
  try {
    return await target.client.command<HacsRepository[]>(
      'hacs/repositories/list',
      category ? { categories: [category] } : {},
    );
  } catch (error) {
    const missing = hacsMissing(error);
    if (missing) return missing;
    throw error;
  }
}

export async function hacsList(
  target: HomeAssistantTarget,
  input: { search?: string; category?: string; installed_only?: boolean },
): Promise<string> {
  const repositories = await hacsRepositories(target, input.category?.trim());
  if (typeof repositories === 'string') return repositories;
  const found = repositories
    .filter(
      (repository) =>
        (!input.installed_only || repository.installed) &&
        matches(
          input.search,
          repository.name,
          repository.full_name,
          repository.description,
        ),
    )
    .sort(
      (a, b) =>
        Number(b.installed) - Number(a.installed) ||
        (b.stars ?? 0) - (a.stars ?? 0),
    );
  if (!found.length) return 'Nenhum repositório do HACS corresponde.';
  return (
    found
      .slice(0, 40)
      .map(
        (repository) =>
          `${repository.name} [${repository.full_name}, id ${repository.id}, ${repository.category}]` +
          (repository.installed
            ? ` instalado ${repository.installed_version ?? '?'}${repository.pending_upgrade ? ` → ${repository.available_version ?? '?'}` : ''}`
            : ` ★${repository.stars ?? 0}`) +
          (repository.description
            ? ` — ${repository.description.slice(0, 160)}`
            : ''),
      )
      .join('\n') +
    (found.length > 40
      ? `\n… e mais ${found.length - 40}. Afina o search.`
      : '')
  );
}

export async function hacs(
  target: HomeAssistantTarget,
  input: {
    action: 'install' | 'remove' | 'add_repository';
    repository: string;
    version?: string;
    category?: string;
  },
): Promise<string> {
  const wanted = input.repository?.trim() ?? '';
  if (!wanted) return 'Falta o repository (id, "dono/nome" ou o nome).';
  if (input.action === 'add_repository') {
    if (
      !/^[\w.-]+\/[\w.-]+$/.test(wanted.replace(/^https:\/\/github\.com\//, ''))
    ) {
      return 'Para acrescentar, o repository é "dono/nome" do GitHub.';
    }
    if (!input.category?.trim()) {
      return 'Falta a category: integration, plugin (cartões), theme, template, python_script ou appdaemon.';
    }
    try {
      await target.client.command('hacs/repositories/add', {
        repository: wanted.replace(/^https:\/\/github\.com\//, ''),
        category: input.category.trim(),
      });
    } catch (error) {
      return hacsMissing(error) ?? `O HACS recusou: ${failure(error)}`;
    }
    return `Repositório ${wanted} acrescentado ao HACS (${input.category}). Para o instalar, usa install.`;
  }
  const repositories = await hacsRepositories(target);
  if (typeof repositories === 'string') return repositories;
  const found = repositories.filter(
    (repository) =>
      String(repository.id) === wanted ||
      normalize(repository.full_name) === normalize(wanted) ||
      normalize(repository.name) === normalize(wanted),
  );
  if (found.length !== 1) {
    return found.length
      ? `Há ${found.length}: ${found.map((repository) => `${repository.full_name} (id ${repository.id})`).join(', ')}. Usa o id.`
      : `Não há "${wanted}" no HACS. Procura com ha_hacs_list ou acrescenta-o com add_repository.`;
  }
  const repository = found[0];
  if (input.action === 'remove') {
    await target.client.command('hacs/repository/remove', {
      repository: repository.id,
    });
    return `${repository.name} desinstalado do HACS.${repository.category === 'integration' ? ' Reinicia o Home Assistant para sair de vez.' : ''}`;
  }
  await target.client.command('hacs/repository/download', {
    repository: repository.id,
    ...(input.version?.trim() ? { version: input.version.trim() } : {}),
  });
  return (
    `${repository.name} instalado pelo HACS${input.version ? ` (${input.version})` : ''}.` +
    (repository.category === 'integration'
      ? ' É uma integração: valida (ha_update_install check_config), reinicia (restart) e depois acrescenta-a com ha_config_flow.'
      : repository.category === 'plugin'
        ? ' É um cartão: o HACS carrega-o nos recursos; confirma em ha_list_dashboards e recarrega o browser.'
        : '')
  );
}

// ── Backups, histórico, templates e o WebSocket livre ───────────────────

export async function haBackups(
  target: HomeAssistantTarget,
  input: { action: 'list' | 'create' },
): Promise<string> {
  if (input.action === 'create') {
    const result = await target.client.generateBackup();
    return `Backup a correr com as definições automáticas do Home Assistant${result.backup_job_id ? ` (trabalho ${result.backup_job_id})` : ''}. Vê-o em ha_backups list daqui a uns minutos.`;
  }
  const info = await target.client.backups();
  const backups = [...info.backups]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 15);
  return [
    `Último automático: ${lisbonStamp(info.last_completed_automatic_backup ?? null)}; próximo: ${lisbonStamp(info.next_automatic_backup ?? null)}.`,
    ...backups.map((backup) => {
      const size = Object.values(backup.agents ?? {}).find(
        (agent) => agent.size,
      )?.size;
      return `${lisbonStamp(backup.date)} ${backup.name} [${backup.backup_id}]${size ? ` ${(size / 1024 / 1024).toFixed(0)} MB` : ''} em ${Object.keys(backup.agents ?? {}).join(', ') || '?'}`;
    }),
  ].join('\n');
}

export async function history(
  target: HomeAssistantTarget,
  input: { entity_id: string | string[]; hours?: number },
): Promise<string> {
  const ids = (
    Array.isArray(input.entity_id) ? input.entity_id : [input.entity_id]
  )
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!ids.length) return 'Falta o entity_id.';
  const hours = Math.min(Math.max(input.hours ?? 24, 1), 24 * 14);
  const end = new Date();
  const start = new Date(end.getTime() - hours * 3_600_000);
  const series = await target.client.history(ids, start, end);
  return (
    series
      .map((points) => {
        const id = points[0]?.entity_id ?? '?';
        const changes = points.slice(-40);
        return `${id} — ${points.length} mudança(s) em ${hours} h:\n${changes
          .map((point) => `  ${lisbonStamp(point.last_changed)} ${point.state}`)
          .join('\n')}${points.length > 40 ? '\n  (só as últimas 40)' : ''}`;
      })
      .join('\n') || 'Sem histórico nesse período.'
  );
}

export async function renderTemplate(
  target: HomeAssistantTarget,
  input: { template: string },
): Promise<string> {
  if (!input.template?.trim()) return 'Falta o template.';
  const result = await target.client.renderTemplate(input.template);
  const text = typeof result === 'string' ? result : JSON.stringify(result);
  return text.length > 6000 ? `${text.slice(0, 6000)}\n… (cortado)` : text;
}

export async function websocketCommand(
  target: HomeAssistantTarget,
  input: { type: string; data?: Record<string, unknown> },
): Promise<string> {
  const type = input.type?.trim() ?? '';
  if (!type) return 'Falta o type do comando.';
  if (/^auth\//.test(type)) {
    return 'Recusado: os comandos auth/* (tokens e utilizadores) não correm por aqui.';
  }
  const result = await target.client.command(type, input.data ?? {});
  return `${type} feito.\n${json(result, 12000)}`;
}
