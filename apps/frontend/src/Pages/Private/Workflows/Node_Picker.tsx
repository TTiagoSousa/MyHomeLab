import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduleAgent } from '../../../Hooks/Schedules/scheduleTypes';
import type { WorkflowNodeType } from '../../../Hooks/Workflows/workflowTypes';
import * as Icon from '../../../Imports/icons';
import { GMAIL_GROUPS, GMAIL_OPERATIONS, PROXMOX_OPERATIONS, type Picker_Entry } from './nodeCatalog';
import Node_Icon from './Node_Icon';
import { HA_GROUPS, HA_OPERATIONS } from './homeAssistantCatalog';
import { OPENGYM_GROUPS, OPENGYM_OPERATIONS } from './openGymCatalog';
import { TREK_GROUPS, TREK_OPERATIONS } from './trekCatalog';
import { ADGUARD_GROUPS, ADGUARD_OPERATIONS } from './adguardCatalog';
import { NEXTCLOUD_GROUPS, NEXTCLOUD_OPERATIONS } from './nextcloudCatalog';
import { FORGEJO_GROUPS, FORGEJO_OPERATIONS } from './forgejoCatalog';
import { DISPATCHARR_GROUPS, DISPATCHARR_OPERATIONS } from './dispatcharrCatalog';
import { GAMETRACKER_GROUPS, GAMETRACKER_OPERATIONS } from './gametrackerCatalog';
import { IMMICH_GROUPS, IMMICH_OPERATIONS } from './immichCatalog';
import { STIRLING_GROUPS, STIRLING_OPERATIONS } from './stirlingCatalog';
import { CLICKHOUSE_GROUPS, CLICKHOUSE_OPERATIONS } from './clickhouseCatalog';
import { NGINX_GROUPS, NGINX_OPERATIONS } from './nginxCatalog';
import { PBS_GROUPS, PBS_OPERATIONS } from './pbsCatalog';
import { FRIGATE_GROUPS, FRIGATE_OPERATIONS } from './frigateCatalog';
import { JELLYFIN_GROUPS, JELLYFIN_OPERATIONS } from './jellyfinCatalog';
import { MEDIA_APP_OPERATIONS } from './mediaAppCatalog';
import { MEDIA_APPS, MEDIA_APP_KINDS } from '../Apps/mediaApps';
import { GITEA_MIRROR_GROUPS, GITEA_MIRROR_OPERATIONS } from './giteaMirrorCatalog';
import { ZIGBEE_DONGLE_GROUPS, ZIGBEE_DONGLE_OPERATIONS } from './zigbeeDongleCatalog';
import { NETBIRD_GROUPS, NETBIRD_OPERATIONS } from './netbirdCatalog';
import { GITHUB_GROUPS, GITHUB_OPERATIONS } from './githubCatalog';
import { COOLIFY_GROUPS, COOLIFY_OPERATIONS } from './coolifyCatalog';

interface Node_Picker_Props {
  agents: ScheduleAgent[];
  onPick: (entry: Picker_Entry) => void;
  onClose: () => void;
}

interface Section {
  key: string;
  entries: Picker_Entry[];
}

const entry = (key: string, type: WorkflowNodeType, config: Record<string, unknown>, nameKey: string): Picker_Entry => ({ key, type, config, nameKey });

const GMAIL_ENTRIES: Picker_Entry[] = GMAIL_OPERATIONS.map((operation) =>
  entry(`gmail-${operation.op}`, 'gmail', { operation: operation.op, accountIds: [], ...(operation.op === 'message.getMany' ? { scope: 'today', max: 40 } : {}) }, `gmailOps.${operation.op}`),
);

const PROXMOX_ENTRY_CONFIG: Record<string, { key: string; config: Record<string, unknown> }> = {
  'disks.list': { key: 'proxmox-list', config: { serverIds: [], vmids: '' } },
  'disks.check': { key: 'proxmox-disk-check', config: { serverIds: [], notify: true } },
  'disk.grow': { key: 'proxmox-grow', config: { target: '', growGb: 20 } },
  'updates.list': { key: 'proxmox-updates', config: { serverIds: [], kinds: [] } },
  'updates.open': { key: 'proxmox-open', config: { serverIds: [], kinds: [] } },
};

const proxmoxEntryConfig = (operation: (typeof PROXMOX_OPERATIONS)[number]) => ({
  ...(operation.fields.includes('server') ? { serverId: '' } : {}),
  ...(operation.fields.includes('guest') ? { target: '' } : {}),
  ...(operation.fields.includes('snapshot') ? { snapshot: '' } : {}),
});

const PROXMOX_ENTRIES: Picker_Entry[] = PROXMOX_OPERATIONS.map((operation) =>
  entry(PROXMOX_ENTRY_CONFIG[operation.op]?.key ?? `proxmox-${operation.op}`, 'proxmox', { operation: operation.op, ...(PROXMOX_ENTRY_CONFIG[operation.op]?.config ?? proxmoxEntryConfig(operation)) }, `proxmoxOps.${operation.op}`),
);

const HA_ENTRIES: Picker_Entry[] = HA_OPERATIONS.map((operation) =>
  entry(`ha-${operation.op}`, 'homeassistant', { operation: operation.op, accountId: '', ...(operation.fields.includes('groups') ? { groups: [] } : {}), ...(operation.fields.includes('hours') ? { hours: 24 } : {}) }, `haOps.${operation.op}`),
);

const OPENGYM_ENTRIES: Picker_Entry[] = OPENGYM_OPERATIONS.map((operation) =>
  entry(`opengym-${operation.op}`, 'opengym', { operation: operation.op, accountId: '', ...(operation.fields.includes('days') ? { days: 30 } : {}) }, `openGymOps.${operation.op}`),
);

const TREK_ENTRIES: Picker_Entry[] = TREK_OPERATIONS.map((operation) => entry(`trek-${operation.op}`, 'trek', { operation: operation.op, accountId: '' }, `trekOps.${operation.op}`));

const ADGUARD_ENTRIES: Picker_Entry[] = ADGUARD_OPERATIONS.map((operation) => entry(`adguard-${operation.op}`, 'adguard', { operation: operation.op, accountId: '' }, `adguardOps.${operation.op}`));

const NEXTCLOUD_ENTRIES: Picker_Entry[] = NEXTCLOUD_OPERATIONS.map((operation) => entry(`nextcloud-${operation.op}`, 'nextcloud', { operation: operation.op, accountId: '' }, `nextcloudOps.${operation.op}`));

const FORGEJO_ENTRIES: Picker_Entry[] = FORGEJO_OPERATIONS.map((operation) => entry(`forgejo-${operation.op}`, 'forgejo', { operation: operation.op, accountId: '' }, `forgejoOps.${operation.op}`));

const DISPATCHARR_ENTRIES: Picker_Entry[] = DISPATCHARR_OPERATIONS.map((operation) => entry(`dispatcharr-${operation.op}`, 'dispatcharr', { operation: operation.op, accountId: '' }, `dispatcharrOps.${operation.op}`));

const GAMETRACKER_ENTRIES: Picker_Entry[] = GAMETRACKER_OPERATIONS.map((operation) => entry(`gametracker-${operation.op}`, 'gametracker', { operation: operation.op, accountId: '' }, `gametrackerOps.${operation.op}`));
const IMMICH_ENTRIES: Picker_Entry[] = IMMICH_OPERATIONS.map((operation) => entry(`immich-${operation.op}`, 'immich', { operation: operation.op, accountId: '' }, `immichOps.${operation.op}`));
const STIRLING_ENTRIES: Picker_Entry[] = STIRLING_OPERATIONS.map((operation) => entry(`stirling-${operation.op}`, 'stirling', { operation: operation.op, accountId: '' }, `stirlingOps.${operation.op}`));
const CLICKHOUSE_ENTRIES: Picker_Entry[] = CLICKHOUSE_OPERATIONS.map((operation) => entry(`clickhouse-${operation.op}`, 'clickhouse', { operation: operation.op, accountId: '' }, `clickhouseOps.${operation.op}`));
const NGINX_ENTRIES: Picker_Entry[] = NGINX_OPERATIONS.map((operation) => entry(`nginx-${operation.op}`, 'nginx', { operation: operation.op, accountId: '' }, `nginxOps.${operation.op}`));
const COOLIFY_ENTRIES: Picker_Entry[] = COOLIFY_OPERATIONS.map((operation) => entry(`coolify-${operation.op}`, 'coolify', { operation: operation.op, accountId: '' }, `coolifyOps.${operation.op}`));
const PBS_ENTRIES: Picker_Entry[] = PBS_OPERATIONS.map((operation) => entry(`pbs-${operation.op}`, 'pbs', { operation: operation.op, accountId: '' }, `pbsOps.${operation.op}`));
const FRIGATE_ENTRIES: Picker_Entry[] = FRIGATE_OPERATIONS.map((operation) => entry(`frigate-${operation.op}`, 'frigate', { operation: operation.op, accountId: '' }, `frigateOps.${operation.op}`));
const MEDIA_APP_ENTRIES: Picker_Entry[] = MEDIA_APP_KINDS.flatMap((app) =>
  MEDIA_APP_OPERATIONS.map((operation) => ({ ...entry(`mediaapp-${app}-${operation.op}`, 'mediaapp', { app, operation: operation.op, accountId: '' }, `mediaAppOps.${operation.op}`), nameValues: { app: MEDIA_APPS[app].name } })),
);
const JELLYFIN_ENTRIES: Picker_Entry[] = JELLYFIN_OPERATIONS.map((operation) => entry(`jellyfin-${operation.op}`, 'jellyfin', { operation: operation.op, accountId: '' }, `jellyfinOps.${operation.op}`));
const ZIGBEE_DONGLE_ENTRIES: Picker_Entry[] = ZIGBEE_DONGLE_OPERATIONS.map((operation) => entry(`zigbeedongle-${operation.op}`, 'zigbeedongle', { operation: operation.op, accountId: '' }, `zigbeeDongleOps.${operation.op}`));
const NETBIRD_ENTRIES: Picker_Entry[] = NETBIRD_OPERATIONS.map((operation) => entry(`netbird-${operation.op}`, 'netbird', { operation: operation.op, accountId: '' }, `netbirdOps.${operation.op}`));
const GITEA_MIRROR_ENTRIES: Picker_Entry[] = GITEA_MIRROR_OPERATIONS.map((operation) => entry(`giteamirror-${operation.op}`, 'giteamirror', { operation: operation.op, accountId: '' }, `giteaMirrorOps.${operation.op}`));
const GITHUB_ENTRIES: Picker_Entry[] = GITHUB_OPERATIONS.map((operation) => entry(`github-${operation.op}`, 'github', { operation: operation.op, accountId: '', repo: '' }, `githubOps.${operation.op}`));

const Node_Picker = ({ agents, onPick, onClose }: Node_Picker_Props) => {
  const { t } = useTranslation('workflows');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'root' | 'gmail' | 'proxmox' | 'homeassistant' | 'opengym' | 'trek' | 'adguard' | 'nextcloud' | 'forgejo' | 'dispatcharr' | 'gametracker' | 'immich' | 'stirling' | 'clickhouse' | 'nginx' | 'coolify' | 'pbs' | 'frigate' | 'jellyfin' | 'mediaapp' | 'giteamirror' | 'github' | 'zigbeedongle' | 'netbird'>('root');

  const sections: Section[] = [
    {
      key: 'homelab',
      entries: [
        entry('todo', 'todo', { listMode: 'choose', listId: '', listName: '', parent: '', title: '', notes: '', dedupeKey: '' }, 'types.todo'),
        entry('calendar', 'calendar', { operation: 'event.create', calendarName: 'Pessoal', title: '', date: '', time: '', durationMinutes: 60, location: '', notes: '', repeat: '', reminderMinutes: '', dedupeKey: '' }, 'types.calendar'),
        entry('board', 'board', { projectId: '', stateId: '', assignee: '', title: '', description: '' }, 'types.board'),
        entry('board-move', 'board', { operation: 'task.move', projectId: '', stateId: '', taskId: '{{pegar.taskId}}' }, 'panel.board.ops.move'),
        entry('board-timer', 'board', { operation: 'task.timer', projectId: '', stateId: '', taskId: '{{pegar.taskId}}', timerMode: 'in', amount: 7, unit: 'days' }, 'panel.board.ops.timer'),
        entry('ping', 'ping', { mode: 'server', serverId: '', accountIds: [], attempts: 2, retrySeconds: 10, title: '', notify: true, todo: true, todoList: 'Servidores', todoParent: 'Serviços em baixo', onlyNew: true }, 'types.ping'),
        entry('notify', 'notify', { kind: 'notice', title: '', message: '' }, 'types.notify'),
        entry('chat', 'chat', { title: '', message: '', conversation: 'new' }, 'types.chat'),
        entry('doc', 'doc', { folder: '', title: '', content: '', mode: 'append' }, 'types.doc'),
        entry('update-open', 'update', { operation: 'update.open', target: 'apps', accountIds: [], providers: [], parts: ['app'] }, 'updateOps.update.open'),
        entry('update-next', 'update', { operation: 'update.next', target: 'host', serverIds: [], accountIds: [] }, 'updateOps.update.next'),
        entry('update-from-column', 'update', { operation: 'update.fromColumn', projectId: '', stateId: '' }, 'updateOps.update.fromColumn'),
        entry('update-has-more', 'update', { operation: 'update.hasMore', projectId: '', stateId: '' }, 'updateOps.update.hasMore'),
        entry('update-study', 'update', { operation: 'update.study', updateId: '', waitHours: 24 }, 'updateOps.update.study'),
        entry('update-ask', 'update', { operation: 'update.ask', updateId: '', waitHours: 72, question: '' }, 'updateOps.update.ask'),
        entry('update-checks', 'update', { operation: 'update.checks', updateId: '', window: '02:00-06:00', minFreeGb: 5, kernelApproval: true, pveApproval: true, majorApproval: true }, 'updateOps.update.checks'),
        entry('update-install', 'update', { operation: 'update.install', updateId: '', waitHours: 12 }, 'updateOps.update.install'),
      ],
    },
    {
      key: 'ai',
      entries: [
        entry('ai-text', 'ai', { task: 'text', prompt: '', docIds: [], question: '' }, 'aiTasks.text'),
        entry('ai-classify', 'ai', { task: 'classify', input: '', categories: [{ name: '', description: '' }], prompt: '', docIds: [] }, 'aiTasks.classify'),
        entry('ai-extract', 'ai', { task: 'extract', input: '', fields: [{ name: '', description: '' }], prompt: '', docIds: [] }, 'aiTasks.extract'),
      ],
    },
    {
      key: 'team',
      entries: agents.map((agent) => ({
        ...entry(`agent-${agent.key}`, 'agent', { agentKey: agent.key, prompt: '', docIds: [], question: '' }, 'picker.agentEntry'),
        nameValues: { name: agent.name },
        agentColor: agent.color,
      })),
    },
    {
      key: 'flow',
      entries: [
        entry('if', 'if', { value: '', op: 'equals', compare: '' }, 'types.if'),
        entry('wait', 'wait', { amount: 10, unit: 'minutes' }, 'types.wait'),
        entry('forEach', 'forEach', { items: '', max: 50, concurrency: 2 }, 'types.forEach'),
        entry('set', 'set', { fields: [{ name: '', value: '' }] }, 'types.set'),
        entry('merge', 'merge', { mode: 'all' }, 'types.merge'),
        entry('subworkflow', 'subworkflow', { workflowId: '', input: '', wait: true }, 'types.subworkflow'),
        entry('filter', 'filter', { items: '', field: '', op: 'equals', compare: '' }, 'types.filter'),
        entry('switch', 'switch', { value: '', cases: [{ name: '', op: 'equals', compare: '' }] }, 'types.switch'),
        entry('stop', 'stop', { status: 'done', message: '' }, 'types.stop'),
        entry('restart', 'stop', { status: 'restart', message: '', maxRestarts: 50 }, 'picker.restart'),
      ],
    },
  ];

  const label = (item: Picker_Entry) => t(item.nameKey, item.nameValues);
  const words = query.trim().toLowerCase();
  const matches = words
    ? [...GMAIL_ENTRIES, ...PROXMOX_ENTRIES, ...HA_ENTRIES, ...OPENGYM_ENTRIES, ...TREK_ENTRIES, ...ADGUARD_ENTRIES, ...NEXTCLOUD_ENTRIES, ...FORGEJO_ENTRIES, ...DISPATCHARR_ENTRIES, ...GAMETRACKER_ENTRIES, ...IMMICH_ENTRIES, ...STIRLING_ENTRIES, ...CLICKHOUSE_ENTRIES, ...NGINX_ENTRIES, ...COOLIFY_ENTRIES, ...PBS_ENTRIES, ...FRIGATE_ENTRIES, ...JELLYFIN_ENTRIES, ...MEDIA_APP_ENTRIES, ...GITEA_MIRROR_ENTRIES, ...GITHUB_ENTRIES, ...ZIGBEE_DONGLE_ENTRIES, ...sections.flatMap((section) => section.entries)].filter((item) =>
        `${label(item)} ${item.type === 'gmail' ? 'gmail email' : item.type === 'homeassistant' ? 'home assistant ha' : item.type === 'proxmox' ? 'proxmox pve' : item.type === 'opengym' ? 'opengym gym ginásio treino' : item.type === 'trek' ? 'trek viagens travel' : item.type === 'adguard' ? 'adguard dns listas bloqueio' : item.type === 'nextcloud' ? 'nextcloud apps cloud ficheiros files' : item.type === 'forgejo' ? 'forgejo git gitea repositórios repos' : item.type === 'dispatcharr' ? 'dispatcharr iptv tv canais channels streams' : item.type === 'gametracker' ? 'gamestracker gametracker jogos games' : item.type === 'immich' ? 'immich fotos photos vídeos videos álbuns albums' : item.type === 'stirling' ? 'stirling pdf documentos documents versão version' : item.type === 'clickhouse' ? 'clickhouse bases de dados databases ping' : item.type === 'nginx' ? 'nginx proxy manager npm proxy certificados certificates' : item.type === 'coolify' ? 'coolify docker deploy recursos resources' : item.type === 'pbs' ? 'pbs proxmox backup server backups datastores cópias' : item.type === 'frigate' ? 'frigate nvr câmaras cameras deteção detection' : item.type === 'jellyfin' ? 'jellyfin media filmes séries movies tv' : item.type === 'mediaapp' ? `${String(item.config.app).toLowerCase()} arr radarr sonarr prowlarr bazarr qbittorrent torrents filmes séries legendas indexadores` : item.type === 'giteamirror' ? 'gitea mirror espelhos mirrors github repositórios repos' : item.type === 'github' ? 'github git issues pull requests actions ci repositórios repos' : item.type === 'zigbeedongle' ? 'sonoff dongle zigbee coordenador z2m zigbee2mqtt' : item.type === 'netbird' ? 'netbird vpn wireguard peers rede network' : ''}`.toLowerCase().includes(words),
      )
    : [];

  const hintKey = (item: Picker_Entry) => {
    if (item.type === 'gmail') return GMAIL_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'gmailWrite' : 'gmailRead';
    if (item.type === 'homeassistant') return HA_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'haWrite' : 'haRead';
    if (item.type === 'opengym') return OPENGYM_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'openGymWrite' : 'openGymRead';
    if (item.type === 'trek') return TREK_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'trekWrite' : 'trekRead';
    if (item.type === 'adguard') return ADGUARD_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'adguardWrite' : 'adguardRead';
    if (item.type === 'dispatcharr') return DISPATCHARR_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'dispatcharrWrite' : 'dispatcharrRead';
    if (item.type === 'gametracker') return GAMETRACKER_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'gametrackerWrite' : 'gametrackerRead';
    if (item.type === 'immich') return IMMICH_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'immichWrite' : 'immichRead';
    if (item.type === 'stirling') return STIRLING_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'stirlingWrite' : 'stirlingRead';
    if (item.type === 'pbs') return PBS_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'pbsWrite' : 'pbsRead';
    if (item.type === 'frigate') return FRIGATE_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'frigateWrite' : 'frigateRead';
    if (item.type === 'mediaapp') return MEDIA_APP_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'mediaAppWrite' : 'mediaAppRead';
    if (item.type === 'jellyfin') return JELLYFIN_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'jellyfinWrite' : 'jellyfinRead';
    if (item.type === 'zigbeedongle') return 'zigbeeDongleRead';
    if (item.type === 'netbird') return 'netbirdRead';
    if (item.type === 'github') return GITHUB_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'githubWrite' : 'githubRead';
    if (item.type === 'giteamirror') return GITEA_MIRROR_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'giteaMirrorWrite' : 'giteaMirrorRead';
    if (item.type === 'coolify') return COOLIFY_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'coolifyWrite' : 'coolifyRead';
    if (item.type === 'nginx') return NGINX_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'nginxWrite' : 'nginxRead';
    if (item.type === 'clickhouse') return CLICKHOUSE_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'clickhouseWrite' : 'clickhouseRead';
    if (item.type === 'forgejo') return FORGEJO_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'forgejoWrite' : 'forgejoRead';
    if (item.type === 'nextcloud') return NEXTCLOUD_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'nextcloudWrite' : 'nextcloudRead';
    if (item.type === 'proxmox' && !PROXMOX_ENTRY_CONFIG[String(item.config.operation)]) return PROXMOX_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'proxmoxWrite' : 'proxmoxRead';
    return item.key.startsWith('agent-') ? 'agent' : item.key;
  };

  const renderEntry = (item: Picker_Entry) => (
    <li key={item.key}>
      <button type='button' onClick={() => onPick(item)}>
        <Node_Icon node={{ type: item.type, config: item.config, name: label(item) }} agentColor={item.agentColor} agentName={item.nameValues?.name} />
        <span className='Node_Picker_text'>
          <b>{label(item)}</b>
          <small>{t(`picker.hints.${hintKey(item)}`)}</small>
        </span>
      </button>
    </li>
  );

  return (
    <div className='Workflow_Drawer Node_Picker' role='dialog' aria-label={t('picker.title')}>
      <header>
        {view !== 'root' ? (
          <button type='button' className='Workflow_Drawer_back' onClick={() => setView('root')}>
            <Icon.Chevron />
            <span>{view === 'gmail' ? 'Gmail' : view === 'homeassistant' ? 'Home Assistant' : view === 'opengym' ? 'openGym' : view === 'trek' ? 'TREK' : view === 'adguard' ? 'AdGuard' : view === 'nextcloud' ? 'Nextcloud' : view === 'forgejo' ? 'Forgejo' : view === 'dispatcharr' ? 'Dispatcharr' : view === 'gametracker' ? 'GamesTracker' : view === 'immich' ? 'Immich' : view === 'stirling' ? 'Stirling-PDF' : view === 'clickhouse' ? 'ClickHouse' : view === 'nginx' ? 'Nginx Proxy Manager' : view === 'coolify' ? 'Coolify' : view === 'pbs' ? 'Proxmox Backup Server' : view === 'frigate' ? 'Frigate' : view === 'jellyfin' ? 'Jellyfin' : view === 'mediaapp' ? t('types.mediaapp') : view === 'giteamirror' ? 'Gitea Mirror' : view === 'github' ? 'GitHub' : view === 'zigbeedongle' ? 'SONOFF Dongle' : view === 'netbird' ? 'NetBird' : 'Proxmox'}</span>
          </button>
        ) : (
          <span className='Workflow_Drawer_title'>{t('picker.title')}</span>
        )}
        <button type='button' className='Workflow_Drawer_close' onClick={onClose} aria-label={t('actions.close')}>
          <Icon.Close />
        </button>
      </header>
      <input className='Node_Picker_search' value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('picker.search')} aria-label={t('picker.search')} autoFocus />
      <div className='Workflow_Drawer_body'>
        {words ? (
          matches.length ? <ul className='Node_Picker_list'>{matches.map(renderEntry)}</ul> : <p className='Workflow_Note'>{t('picker.noResults')}</p>
        ) : view === 'proxmox' ? (
          <ul className='Node_Picker_list'>{PROXMOX_ENTRIES.map(renderEntry)}</ul>
        ) : view === 'homeassistant' ? (
          HA_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`haGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{HA_ENTRIES.filter((item) => HA_OPERATIONS.find((operation) => `ha-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'opengym' ? (
          OPENGYM_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`openGymGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{OPENGYM_ENTRIES.filter((item) => OPENGYM_OPERATIONS.find((operation) => `opengym-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'trek' ? (
          TREK_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`trekGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{TREK_ENTRIES.filter((item) => TREK_OPERATIONS.find((operation) => `trek-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'adguard' ? (
          ADGUARD_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`adguardGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{ADGUARD_ENTRIES.filter((item) => ADGUARD_OPERATIONS.find((operation) => `adguard-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'nextcloud' ? (
          NEXTCLOUD_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`nextcloudGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{NEXTCLOUD_ENTRIES.filter((item) => NEXTCLOUD_OPERATIONS.find((operation) => `nextcloud-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'forgejo' ? (
          FORGEJO_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`forgejoGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{FORGEJO_ENTRIES.filter((item) => FORGEJO_OPERATIONS.find((operation) => `forgejo-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'dispatcharr' ? (
          DISPATCHARR_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`dispatcharrGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{DISPATCHARR_ENTRIES.filter((item) => DISPATCHARR_OPERATIONS.find((operation) => `dispatcharr-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'gametracker' ? (
          GAMETRACKER_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`gametrackerGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{GAMETRACKER_ENTRIES.filter((item) => GAMETRACKER_OPERATIONS.find((operation) => `gametracker-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'immich' ? (
          IMMICH_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`immichGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{IMMICH_ENTRIES.filter((item) => IMMICH_OPERATIONS.find((operation) => `immich-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'stirling' ? (
          STIRLING_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`stirlingGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{STIRLING_ENTRIES.filter((item) => STIRLING_OPERATIONS.find((operation) => `stirling-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'frigate' ? (
          FRIGATE_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`frigateGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{FRIGATE_ENTRIES.filter((item) => FRIGATE_OPERATIONS.find((operation) => `frigate-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'mediaapp' ? (
          MEDIA_APP_KINDS.map((app) => (
            <section key={app}>
              <span className='Workflow_Field_label'>{MEDIA_APPS[app].name}</span>
              <ul className='Node_Picker_list'>{MEDIA_APP_ENTRIES.filter((item) => item.config.app === app).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'jellyfin' ? (
          JELLYFIN_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`jellyfinGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{JELLYFIN_ENTRIES.filter((item) => JELLYFIN_OPERATIONS.find((operation) => `jellyfin-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'github' ? (
          GITHUB_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`githubGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{GITHUB_ENTRIES.filter((item) => GITHUB_OPERATIONS.find((operation) => `github-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'giteamirror' ? (
          GITEA_MIRROR_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`giteaMirrorGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{GITEA_MIRROR_ENTRIES.filter((item) => GITEA_MIRROR_OPERATIONS.find((operation) => `giteamirror-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'netbird' ? (
          NETBIRD_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`netbirdGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{NETBIRD_ENTRIES.filter((item) => NETBIRD_OPERATIONS.find((operation) => `netbird-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'zigbeedongle' ? (
          ZIGBEE_DONGLE_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`zigbeeDongleGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{ZIGBEE_DONGLE_ENTRIES.filter((item) => ZIGBEE_DONGLE_OPERATIONS.find((operation) => `zigbeedongle-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'pbs' ? (
          PBS_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`pbsGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{PBS_ENTRIES.filter((item) => PBS_OPERATIONS.find((operation) => `pbs-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'coolify' ? (
          COOLIFY_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`coolifyGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{COOLIFY_ENTRIES.filter((item) => COOLIFY_OPERATIONS.find((operation) => `coolify-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'nginx' ? (
          NGINX_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`nginxGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{NGINX_ENTRIES.filter((item) => NGINX_OPERATIONS.find((operation) => `nginx-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'clickhouse' ? (
          CLICKHOUSE_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`clickhouseGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>{CLICKHOUSE_ENTRIES.filter((item) => CLICKHOUSE_OPERATIONS.find((operation) => `clickhouse-${operation.op}` === item.key)?.group === group).map(renderEntry)}</ul>
            </section>
          ))
        ) : view === 'gmail' ? (
          GMAIL_GROUPS.map((group) => (
            <section key={group}>
              <span className='Workflow_Field_label'>{t(`gmailGroups.${group}`)}</span>
              <ul className='Node_Picker_list'>
                {GMAIL_ENTRIES.filter((item) => GMAIL_OPERATIONS.find((operation) => `gmail-${operation.op}` === item.key)?.group === group).map(renderEntry)}
              </ul>
            </section>
          ))
        ) : (
          <>
            <section>
              <span className='Workflow_Field_label'>{t('picker.sections.apps')}</span>
              <ul className='Node_Picker_list'>
                <li>
                  <button type='button' onClick={() => setView('gmail')}>
                    <Node_Icon node={{ type: 'gmail', config: {}, name: 'Gmail' }} />
                    <span className='Node_Picker_text'>
                      <b>Gmail</b>
                      <small>{t('picker.gmailHint', { count: GMAIL_OPERATIONS.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('proxmox')}>
                    <Node_Icon node={{ type: 'proxmox', config: {}, name: 'Proxmox' }} />
                    <span className='Node_Picker_text'>
                      <b>Proxmox</b>
                      <small>{t('picker.proxmoxHint', { count: PROXMOX_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('homeassistant')}>
                    <Node_Icon node={{ type: 'homeassistant', config: {}, name: 'Home Assistant' }} />
                    <span className='Node_Picker_text'>
                      <b>Home Assistant</b>
                      <small>{t('picker.homeassistantHint', { count: HA_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('opengym')}>
                    <Node_Icon node={{ type: 'opengym', config: {}, name: 'openGym' }} />
                    <span className='Node_Picker_text'>
                      <b>openGym</b>
                      <small>{t('picker.opengymHint', { count: OPENGYM_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('trek')}>
                    <Node_Icon node={{ type: 'trek', config: {}, name: 'TREK' }} />
                    <span className='Node_Picker_text'>
                      <b>TREK</b>
                      <small>{t('picker.trekHint', { count: TREK_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('adguard')}>
                    <Node_Icon node={{ type: 'adguard', config: {}, name: 'AdGuard' }} />
                    <span className='Node_Picker_text'>
                      <b>AdGuard</b>
                      <small>{t('picker.adguardHint', { count: ADGUARD_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('nextcloud')}>
                    <Node_Icon node={{ type: 'nextcloud', config: {}, name: 'Nextcloud' }} />
                    <span className='Node_Picker_text'>
                      <b>Nextcloud</b>
                      <small>{t('picker.nextcloudHint', { count: NEXTCLOUD_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('forgejo')}>
                    <Node_Icon node={{ type: 'forgejo', config: {}, name: 'Forgejo' }} />
                    <span className='Node_Picker_text'>
                      <b>Forgejo</b>
                      <small>{t('picker.forgejoHint', { count: FORGEJO_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('dispatcharr')}>
                    <Node_Icon node={{ type: 'dispatcharr', config: {}, name: 'Dispatcharr' }} />
                    <span className='Node_Picker_text'>
                      <b>Dispatcharr</b>
                      <small>{t('picker.dispatcharrHint', { count: DISPATCHARR_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('gametracker')}>
                    <Node_Icon node={{ type: 'gametracker', config: {}, name: 'GamesTracker' }} />
                    <span className='Node_Picker_text'>
                      <b>GamesTracker</b>
                      <small>{t('picker.gametrackerHint', { count: GAMETRACKER_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('immich')}>
                    <Node_Icon node={{ type: 'immich', config: {}, name: 'Immich' }} />
                    <span className='Node_Picker_text'>
                      <b>Immich</b>
                      <small>{t('picker.immichHint', { count: IMMICH_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('stirling')}>
                    <Node_Icon node={{ type: 'stirling', config: {}, name: 'Stirling-PDF' }} />
                    <span className='Node_Picker_text'>
                      <b>Stirling-PDF</b>
                      <small>{t('picker.stirlingHint', { count: STIRLING_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('clickhouse')}>
                    <Node_Icon node={{ type: 'clickhouse', config: {}, name: 'ClickHouse' }} />
                    <span className='Node_Picker_text'>
                      <b>ClickHouse</b>
                      <small>{t('picker.clickhouseHint', { count: CLICKHOUSE_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('nginx')}>
                    <Node_Icon node={{ type: 'nginx', config: {}, name: 'Nginx Proxy Manager' }} />
                    <span className='Node_Picker_text'>
                      <b>Nginx Proxy Manager</b>
                      <small>{t('picker.nginxHint', { count: NGINX_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('coolify')}>
                    <Node_Icon node={{ type: 'coolify', config: {}, name: 'Coolify' }} />
                    <span className='Node_Picker_text'>
                      <b>Coolify</b>
                      <small>{t('picker.coolifyHint', { count: COOLIFY_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('pbs')}>
                    <Node_Icon node={{ type: 'pbs', config: {}, name: 'PBS' }} />
                    <span className='Node_Picker_text'>
                      <b>Proxmox Backup Server</b>
                      <small>{t('picker.pbsHint', { count: PBS_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('frigate')}>
                    <Node_Icon node={{ type: 'frigate', config: {}, name: 'Frigate' }} />
                    <span className='Node_Picker_text'>
                      <b>Frigate</b>
                      <small>{t('picker.frigateHint', { count: FRIGATE_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('mediaapp')}>
                    <Node_Icon node={{ type: 'mediaapp', config: { app: 'RADARR' }, name: t('types.mediaapp') }} />
                    <span className='Node_Picker_text'>
                      <b>{t('types.mediaapp')}</b>
                      <small>{t('picker.mediaAppHint')}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('jellyfin')}>
                    <Node_Icon node={{ type: 'jellyfin', config: {}, name: 'Jellyfin' }} />
                    <span className='Node_Picker_text'>
                      <b>Jellyfin</b>
                      <small>{t('picker.jellyfinHint', { count: JELLYFIN_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('giteamirror')}>
                    <Node_Icon node={{ type: 'giteamirror', config: {}, name: 'Gitea Mirror' }} />
                    <span className='Node_Picker_text'>
                      <b>Gitea Mirror</b>
                      <small>{t('picker.giteaMirrorHint', { count: GITEA_MIRROR_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('github')}>
                    <Node_Icon node={{ type: 'github', config: {}, name: 'GitHub' }} />
                    <span className='Node_Picker_text'>
                      <b>GitHub</b>
                      <small>{t('picker.githubHint', { count: GITHUB_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('zigbeedongle')}>
                    <Node_Icon node={{ type: 'zigbeedongle', config: {}, name: 'SONOFF Dongle' }} />
                    <span className='Node_Picker_text'>
                      <b>SONOFF Dongle</b>
                      <small>{t('picker.zigbeeDongleHint', { count: ZIGBEE_DONGLE_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
                <li>
                  <button type='button' onClick={() => setView('netbird')}>
                    <Node_Icon node={{ type: 'netbird', config: {}, name: 'NetBird' }} />
                    <span className='Node_Picker_text'>
                      <b>NetBird</b>
                      <small>{t('picker.netbirdHint', { count: NETBIRD_ENTRIES.length })}</small>
                    </span>
                    <span className='Node_Picker_more'>
                      <Icon.Chevron />
                    </span>
                  </button>
                </li>
              </ul>
            </section>
            {sections.map((section) =>
              section.entries.length ? (
                <section key={section.key}>
                  <span className='Workflow_Field_label'>{t(`picker.sections.${section.key}`)}</span>
                  <ul className='Node_Picker_list'>{section.entries.map(renderEntry)}</ul>
                </section>
              ) : null,
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Node_Picker;
