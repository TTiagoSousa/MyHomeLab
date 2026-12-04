import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduleAgent } from '../../../Hooks/Schedules/scheduleTypes';
import type { WorkflowNodeType } from '../../../Hooks/Workflows/workflowTypes';
import * as Icon from '../../../Imports/icons';
import { GMAIL_GROUPS, GMAIL_OPERATIONS, type Picker_Entry } from './nodeCatalog';
import Node_Icon from './Node_Icon';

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

const Node_Picker = ({ agents, onPick, onClose }: Node_Picker_Props) => {
  const { t } = useTranslation('workflows');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'root' | 'gmail'>('root');

  const sections: Section[] = [
    {
      key: 'homelab',
      entries: [
        entry('todo', 'todo', { listId: '', title: '', notes: '' }, 'types.todo'),
        entry('board', 'board', { projectId: '', stateId: '', assignee: '', title: '', description: '' }, 'types.board'),
        entry('notify', 'notify', { title: '', message: '' }, 'types.notify'),
        entry('chat', 'chat', { title: '', message: '', conversation: 'new' }, 'types.chat'),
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
        entry('forEach', 'forEach', { items: '', max: 50 }, 'types.forEach'),
        entry('filter', 'filter', { items: '', field: '', op: 'equals', compare: '' }, 'types.filter'),
        entry('switch', 'switch', { value: '', cases: [{ name: '', op: 'equals', compare: '' }] }, 'types.switch'),
        entry('stop', 'stop', { status: 'done', message: '' }, 'types.stop'),
      ],
    },
  ];

  const label = (item: Picker_Entry) => t(item.nameKey, item.nameValues);
  const words = query.trim().toLowerCase();
  const matches = words
    ? [...GMAIL_ENTRIES, ...sections.flatMap((section) => section.entries)].filter((item) =>
        `${label(item)} ${item.type === 'gmail' ? 'gmail email' : ''}`.toLowerCase().includes(words),
      )
    : [];

  const renderEntry = (item: Picker_Entry) => (
    <li key={item.key}>
      <button type='button' onClick={() => onPick(item)}>
        <Node_Icon node={{ type: item.type, config: item.config, name: label(item) }} agentColor={item.agentColor} agentName={item.nameValues?.name} />
        <span className='Node_Picker_text'>
          <b>{label(item)}</b>
          <small>{t(`picker.hints.${item.type === 'gmail' ? (GMAIL_OPERATIONS.find((operation) => operation.op === item.config.operation)?.write ? 'gmailWrite' : 'gmailRead') : item.key.startsWith('agent-') ? 'agent' : item.key}`)}</small>
        </span>
      </button>
    </li>
  );

  return (
    <div className='Workflow_Drawer Node_Picker' role='dialog' aria-label={t('picker.title')}>
      <header>
        {view === 'gmail' ? (
          <button type='button' className='Workflow_Drawer_back' onClick={() => setView('root')}>
            <Icon.Chevron />
            <span>Gmail</span>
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
