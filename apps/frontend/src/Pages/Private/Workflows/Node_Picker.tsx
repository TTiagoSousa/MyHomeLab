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

const Node_Picker = ({ agents, onPick, onClose }: Node_Picker_Props) => {
  const { t } = useTranslation('workflows');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'root' | 'gmail' | 'proxmox' | 'homeassistant' | 'opengym' | 'trek' | 'adguard'>('root');

  const sections: Section[] = [
    {
      key: 'homelab',
      entries: [
        entry('todo', 'todo', { listId: '', title: '', notes: '' }, 'types.todo'),
        entry('board', 'board', { projectId: '', stateId: '', assignee: '', title: '', description: '' }, 'types.board'),
        entry('board-move', 'board', { operation: 'task.move', projectId: '', stateId: '', taskId: '{{pegar.taskId}}' }, 'panel.board.ops.move'),
        entry('notify', 'notify', { title: '', message: '' }, 'types.notify'),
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
    ? [...GMAIL_ENTRIES, ...PROXMOX_ENTRIES, ...HA_ENTRIES, ...OPENGYM_ENTRIES, ...TREK_ENTRIES, ...ADGUARD_ENTRIES, ...sections.flatMap((section) => section.entries)].filter((item) =>
        `${label(item)} ${item.type === 'gmail' ? 'gmail email' : item.type === 'homeassistant' ? 'home assistant ha' : item.type === 'proxmox' ? 'proxmox pve' : item.type === 'opengym' ? 'opengym gym ginásio treino' : item.type === 'trek' ? 'trek viagens travel' : item.type === 'adguard' ? 'adguard dns listas bloqueio' : ''}`.toLowerCase().includes(words),
      )
    : [];

  const hintKey = (item: Picker_Entry) => {
    if (item.type === 'gmail') return GMAIL_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'gmailWrite' : 'gmailRead';
    if (item.type === 'homeassistant') return HA_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'haWrite' : 'haRead';
    if (item.type === 'opengym') return OPENGYM_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'openGymWrite' : 'openGymRead';
    if (item.type === 'trek') return TREK_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'trekWrite' : 'trekRead';
    if (item.type === 'adguard') return ADGUARD_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'adguardWrite' : 'adguardRead';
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
            <span>{view === 'gmail' ? 'Gmail' : view === 'homeassistant' ? 'Home Assistant' : view === 'opengym' ? 'openGym' : view === 'trek' ? 'TREK' : view === 'adguard' ? 'AdGuard' : 'Proxmox'}</span>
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
