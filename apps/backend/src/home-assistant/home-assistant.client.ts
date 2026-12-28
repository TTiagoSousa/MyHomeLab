import { Readable } from 'stream';
import axios, { AxiosInstance } from 'axios';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { haSocketCommands, HaSocketCommand } from './home-assistant.socket';
import { createLanAxios } from 'src/integrations/lanAxios';

/** O repositório das releases do Home Assistant (a versão do Core). */
export const HOME_ASSISTANT_REPOSITORY = 'home-assistant/core';

/** "http://ha.lan:8123/" → "http://ha.lan:8123". */
export const normalizeHomeAssistantUrl = (url: string) =>
  url.trim().replace(/\/+$/, '');

/** O que se edita como configuração: cada um vive no seu ficheiro YAML do HA. */
export type HaConfigKind = 'automation' | 'script' | 'scene';

export interface HaConfig {
  version: string;
  location_name?: string;
  time_zone?: string;
  components?: string[];
}

export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

export interface HaServiceDomain {
  domain: string;
  services: Record<
    string,
    {
      name?: string;
      description?: string;
      fields?: Record<
        string,
        { name?: string; description?: string; required?: boolean }
      >;
    }
  >;
}

export interface HaUser {
  id: string;
  name: string;
  is_owner: boolean;
  is_admin: boolean;
}

export interface HaEntityEntry {
  entity_id: string;
  unique_id?: string;
  name: string | null;
  original_name?: string | null;
  icon: string | null;
  platform: string;
  area_id: string | null;
  device_id: string | null;
  disabled_by: string | null;
  hidden_by: string | null;
  entity_category: string | null;
}

export interface HaArea {
  area_id: string;
  name: string;
  floor_id?: string | null;
}

export interface HaDevice {
  id: string;
  name: string | null;
  name_by_user: string | null;
  manufacturer: string | null;
  model: string | null;
  area_id: string | null;
  disabled_by: string | null;
}

/** O que o HA diz quando recusa um pedido: o `message` do corpo, se o houver. */
const haMessage = (data: unknown) =>
  typeof data === 'object' && data && 'message' in data
    ? String(data.message)
    : typeof data === 'string' && data.length < 300
      ? data
      : '';

/**
 * O Home Assistant com um token de acesso de longa duração: a REST API
 * (`/api/...`) para estados, serviços e as configurações das automações,
 * scripts e cenas, e a WebSocket para os registos e os backups.
 */
export function createHomeAssistantClient(baseUrl: string, token: string) {
  const http: AxiosInstance = createLanAxios({
    baseURL: `${normalizeHomeAssistantUrl(baseUrl)}/api`,
    headers: { Authorization: `Bearer ${token}` },
    timeout: 20_000,
  });

  async function request<T>(
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: unknown,
  ): Promise<T> {
    try {
      const response = await http.request<T>({ method, url: path, data: body });
      return response.data;
    } catch (error) {
      if (!axios.isAxiosError(error) || !error.response) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `Não foi possível falar com o Home Assistant: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const status = error.response.status;
      const data: unknown = error.response.data;
      if (status === 401 || status === 403) {
        throw new AppIntegrationError(
          'APP_AUTH_FAILED',
          status === 401
            ? 'O Home Assistant recusou o token.'
            : `O token do Home Assistant não pode fazer isto (${path}) — precisa de ser de um administrador.`,
        );
      }
      const detail = haMessage(data);
      throw new AppIntegrationError(
        status >= 500 ? 'APP_UNREACHABLE' : 'APP_NOT_SUPPORTED',
        `O Home Assistant respondeu ${status} em ${path}${detail ? `: ${detail}` : ''}`,
      );
    }
  }

  const socket = (commands: HaSocketCommand[]) =>
    haSocketCommands(baseUrl, token, commands);

  const configPath = (kind: HaConfigKind, id: string) =>
    `/config/${kind}/config/${encodeURIComponent(id)}`;

  return {
    config: () => request<HaConfig>('get', '/config'),
    states: () => request<HaState[]>('get', '/states'),
    state: (entityId: string) =>
      request<HaState>('get', `/states/${encodeURIComponent(entityId)}`),
    services: () => request<HaServiceDomain[]>('get', '/services'),
    callService: (
      domain: string,
      service: string,
      data: Record<string, unknown>,
      returnResponse: boolean,
    ) =>
      request<unknown>(
        'post',
        `/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}${returnResponse ? '?return_response' : ''}`,
        data,
      ),
    getConfig: (kind: HaConfigKind, id: string) =>
      request<Record<string, unknown>>('get', configPath(kind, id)),
    /** Cria ou substitui; o HA valida, grava no YAML e recarrega. */
    saveConfig: (kind: HaConfigKind, id: string, config: unknown) =>
      request<{ result: string }>('post', configPath(kind, id), config),
    deleteConfig: (kind: HaConfigKind, id: string) =>
      request<{ result: string }>('delete', configPath(kind, id)),
    checkConfig: () =>
      request<{ result: 'valid' | 'invalid'; errors: string | null }>(
        'post',
        '/config/core/check_config',
      ),

    socket,
    /** Um comando WebSocket sozinho: devolve o `result` dele. */
    async command<T = unknown>(
      type: string,
      payload: Record<string, unknown> = {},
    ): Promise<T> {
      const [result] = await socket([{ ...payload, type }]);
      return result as T;
    },
    /** Um pedido REST livre em /api (os fluxos de configuração, recarregar integrações…). */
    rest: <T = unknown>(
      method: 'get' | 'post' | 'delete',
      path: string,
      body?: unknown,
    ) => request<T>(method, path, body),
    async currentUser(): Promise<HaUser> {
      const [user] = (await socket([{ type: 'auth/current_user' }])) as [
        HaUser,
      ];
      return user;
    },
    /** A ficha de um add-on no Supervisor (o endereço do repositório, a versão…). */
    async addonInfo(slug: string) {
      const [info] = (await socket([
        {
          type: 'supervisor/api',
          endpoint: `/addons/${encodeURIComponent(slug)}/info`,
          method: 'get',
        },
      ])) as [{ url?: string | null; repository?: string; version?: string }];
      return info;
    },
    async registries() {
      const [entities, areas, devices] = (await socket([
        { type: 'config/entity_registry/list' },
        { type: 'config/area_registry/list' },
        { type: 'config/device_registry/list' },
      ])) as [HaEntityEntry[], HaArea[], HaDevice[]];
      return { entities, areas, devices };
    },
    async updateEntity(entityId: string, changes: Record<string, unknown>) {
      const [result] = (await socket([
        {
          type: 'config/entity_registry/update',
          entity_id: entityId,
          ...changes,
        },
      ])) as [{ entity_entry: HaEntityEntry }];
      return result.entity_entry;
    },
    async systemLog() {
      const [entries] = (await socket([{ type: 'system_log/list' }])) as [
        {
          name: string;
          message: string[];
          level: string;
          source: [string, number];
          timestamp: number;
          count: number;
        }[],
      ];
      return entries;
    },

    /** O histórico de estados (uma lista por entidade), sem atributos. */
    history: (entityIds: string[], start: Date, end: Date) =>
      request<{ entity_id?: string; state: string; last_changed: string }[][]>(
        'get',
        `/history/period/${encodeURIComponent(start.toISOString())}?filter_entity_id=${encodeURIComponent(entityIds.join(','))}&end_time=${encodeURIComponent(end.toISOString())}&minimal_response&no_attributes`,
      ),
    logbook: (start: Date, end: Date, entityId?: string) =>
      request<
        {
          when: string;
          name?: string;
          message?: string;
          entity_id?: string;
          state?: string;
          domain?: string;
        }[]
      >(
        'get',
        `/logbook/${encodeURIComponent(start.toISOString())}?end_time=${encodeURIComponent(end.toISOString())}${entityId ? `&entity=${encodeURIComponent(entityId)}` : ''}`,
      ),
    calendarEvents: (entityId: string, start: Date, end: Date) =>
      request<
        {
          summary: string;
          start: { dateTime?: string; date?: string };
          end: { dateTime?: string; date?: string };
          description?: string | null;
          location?: string | null;
        }[]
      >(
        'get',
        `/calendars/${encodeURIComponent(entityId)}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`,
      ),
    renderTemplate: (template: string) =>
      request<string>('post', '/template', { template }),
    errorLog: () => request<string>('get', '/error_log'),
    fireEvent: (eventType: string, data: Record<string, unknown>) =>
      request<{ message: string }>(
        'post',
        `/events/${encodeURIComponent(eventType)}`,
        data,
      ),
    /** A imagem atual de uma câmara. */
    async cameraImage(entityId: string) {
      try {
        const response = await http.get<ArrayBuffer>(
          `/camera_proxy/${encodeURIComponent(entityId)}`,
          { responseType: 'arraybuffer' },
        );
        return {
          data: Buffer.from(response.data),
          contentType: String(response.headers['content-type'] ?? 'image/jpeg'),
        };
      } catch (error) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `O Home Assistant não deu a imagem de ${entityId}: ${axios.isAxiosError(error) && error.response ? `respondeu ${error.response.status}` : String(error)}`,
        );
      }
    },
    async statistics(
      statisticIds: string[],
      start: Date,
      end: Date,
      period: '5minute' | 'hour' | 'day' | 'week' | 'month',
    ) {
      const [result] = (await socket([
        {
          type: 'recorder/statistics_during_period',
          statistic_ids: statisticIds,
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          period,
          types: ['mean', 'min', 'max', 'sum', 'state', 'change'],
        },
      ])) as [Record<string, Record<string, number | null>[]>];
      return result;
    },
    async dashboard(urlPath: string | null) {
      const [config] = (await socket([
        { type: 'lovelace/config', url_path: urlPath, force: false },
      ])) as [Record<string, unknown>];
      return config;
    },
    async updateDevice(deviceId: string, changes: Record<string, unknown>) {
      const [device] = (await socket([
        {
          type: 'config/device_registry/update',
          device_id: deviceId,
          ...changes,
        },
      ])) as [HaDevice];
      return device;
    },
    async backups() {
      const [info] = (await socket([{ type: 'backup/info' }])) as [
        {
          backups: {
            backup_id: string;
            name: string;
            date: string;
            agents?: Record<string, { size?: number; protected?: boolean }>;
            with_automatic_settings?: boolean | null;
          }[];
          last_completed_automatic_backup?: string | null;
          next_automatic_backup?: string | null;
        },
      ];
      return info;
    },
    async backupAgents() {
      const [info] = (await socket([{ type: 'backup/agents/info' }])) as [
        { agents: { agent_id: string; name?: string }[] },
      ];
      return info.agents;
    },
    /** Um backup com as definições automáticas dele (onde guarda, o que leva, a password). */
    async generateBackup() {
      const [result] = (await socket([
        { type: 'backup/generate_with_automatic_settings' },
      ])) as [{ backup_job_id?: string }];
      return result;
    },
    async deleteBackup(backupId: string) {
      const [result] = (await socket([
        { type: 'backup/delete', backup_id: backupId },
      ])) as [{ agent_errors?: Record<string, string> }];
      return result;
    },
    /** Repõe o Home Assistant (configuração e base de dados) a partir de um backup; reinicia. */
    async restoreBackup(backupId: string, agentId: string, password?: string) {
      const [result] = await socket([
        {
          type: 'backup/restore',
          backup_id: backupId,
          agent_id: agentId,
          ...(password ? { password } : {}),
          restore_database: true,
          restore_homeassistant: true,
        },
      ]);
      return result;
    },
    /**
     * Um registo em texto do Supervisor (do Core ou de uma app), pelo proxy /api/hassio do HA
     * (o WebSocket só dá JSON). Precisa de um token de admin e de um HA com Supervisor.
     */
    async supervisorLogs(path: string, lines: number) {
      try {
        const response = await http.get<string>(`/hassio${path}`, {
          headers: { Accept: 'text/plain', Range: `entries=:-${lines}:` },
          responseType: 'text',
        });
        return String(response.data);
      } catch (error) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `O Home Assistant não deu o registo (${path}): ${axios.isAxiosError(error) && error.response ? `respondeu ${error.response.status}` : String(error)}`,
        );
      }
    },
    /** Um pedido ao Supervisor (add-ons, host…), pelo WebSocket. */
    async supervisor<T>(endpoint: string) {
      const [result] = (await socket([
        { type: 'supervisor/api', endpoint, method: 'get' },
      ])) as [T];
      return result;
    },

    /** O ficheiro do backup tal como está guardado (encriptado, se for o caso), em stream. */
    async downloadBackup(backupId: string, agentId: string) {
      try {
        const response = await http.get<Readable>(
          `/backup/download/${encodeURIComponent(backupId)}`,
          { params: { agent_id: agentId }, responseType: 'stream', timeout: 0 },
        );
        return {
          stream: response.data,
          size: response.headers['content-length'] as string | undefined,
        };
      } catch (error) {
        if (
          axios.isAxiosError(error) &&
          (error.response?.status === 401 || error.response?.status === 403)
        ) {
          throw new AppIntegrationError(
            'APP_AUTH_FAILED',
            'O Home Assistant recusou o token — descarregar backups precisa de um token de admin.',
          );
        }
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `Não foi possível descarregar o backup do Home Assistant: ${axios.isAxiosError(error) && error.response ? `respondeu ${error.response.status}` : String(error)}`,
        );
      }
    },
  };
}

export type HomeAssistantClient = ReturnType<typeof createHomeAssistantClient>;
