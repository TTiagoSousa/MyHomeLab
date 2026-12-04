import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { WorkflowNode, WorkflowNodeConfig } from '../../../Hooks/Workflows/workflowTypes';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';
import * as Icon from '../../../Imports/icons';
import {
  CONDITION_OPS,
  GMAIL_GROUPS,
  GMAIL_OPERATIONS,
  NO_COMPARE_OPS,
  caseEntries,
  configList,
  configString,
  defaultTimeout,
  gmailOperation,
  namedEntries,
  newEntryPort,
  withEntryPorts,
  type Case_Entry,
  type Named_Entry,
} from './nodeCatalog';
import { Check_Field, Docs_Picker, Field, Segmented, Template_Field, Toggle_Chips, type Data_Source } from './Workflow_Fields';

interface Node_Params_Props {
  node: WorkflowNode;
  sources: Data_Source[];
  emailSources: { token: string; label: string }[];
  options: Workflow_Options;
  workflowAgent: string | null;
  onChange: (node: WorkflowNode) => void;
}

const REPEATS = ['DAILY', 'WEEKLY', 'MONTHLY', 'ONCE'];
const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7'];
const SCOPES = ['today', 'unread', 'inbox', 'query'];
const UNITS = ['minutes', 'hours', 'days'];
const EVERY = [5, 10, 15, 30, 60, 120, 360, 720, 1440];

const toLocalInput = (iso: string) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

interface Entries_Editor_Props {
  id: string;
  entries: Named_Entry[];
  nameLabel: string;
  descriptionLabel: string;
  addLabel: string;
  onChange: (entries: Named_Entry[]) => void;
}

const Entries_Editor = ({ id, entries, nameLabel, descriptionLabel, addLabel, onChange }: Entries_Editor_Props) => {
  const { t } = useTranslation('workflows');
  const stable = withEntryPorts(entries);
  const commit = (next: Named_Entry[]) => onChange(withEntryPorts(next));
  const update = (index: number, patch: Partial<Named_Entry>) => commit(stable.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));
  return (
    <div className='Workflow_Entries'>
      {stable.map((entry, index) => (
        <div key={entry.port} className='Workflow_Entry'>
          <Global_Input id={`${id}-name-${index}`} value={entry.name} onChange={(event) => update(index, { name: event.target.value })} placeholder={nameLabel} ariaLabel={nameLabel} />
          <Global_Input id={`${id}-description-${index}`} value={entry.description} onChange={(event) => update(index, { description: event.target.value })} placeholder={descriptionLabel} ariaLabel={descriptionLabel} />
          <button type='button' className='Workflow_Icon_Button' aria-label={t('panel.removeEntry')} onClick={() => commit(stable.filter((_, position) => position !== index))}>
            <Icon.Close />
          </button>
        </div>
      ))}
      <button type='button' className='Workflow_Ghost small' onClick={() => commit([...stable, { port: newEntryPort(stable.map((entry) => entry.port)), name: '', description: '' }])}>
        <Icon.Plus />
        {addLabel}
      </button>
    </div>
  );
};

interface Cases_Editor_Props {
  id: string;
  cases: Case_Entry[];
  onChange: (cases: Case_Entry[]) => void;
}

const Cases_Editor = ({ id, cases, onChange }: Cases_Editor_Props) => {
  const { t } = useTranslation('workflows');
  const stable = withEntryPorts(cases);
  const commit = (next: Case_Entry[]) => onChange(withEntryPorts(next));
  const update = (index: number, patch: Partial<Case_Entry>) => commit(stable.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));
  return (
    <div className='Workflow_Entries'>
      {stable.map((entry, index) => (
        <div key={entry.port} className='Workflow_Case'>
          <Global_Input id={`${id}-name-${index}`} value={entry.name} onChange={(event) => update(index, { name: event.target.value })} placeholder={t('panel.switch.caseName')} ariaLabel={t('panel.switch.caseName')} />
          <Global_Dropdown value={entry.op} onChange={(op) => update(index, { op })} options={CONDITION_OPS.map((value) => ({ value, label: t(`panel.if.ops.${value}`) }))} />
          {NO_COMPARE_OPS.includes(entry.op) ? (
            <span />
          ) : (
            <Global_Input id={`${id}-compare-${index}`} value={entry.compare} onChange={(event) => update(index, { compare: event.target.value })} placeholder={t('panel.if.compare')} ariaLabel={t('panel.if.compare')} />
          )}
          <button type='button' className='Workflow_Icon_Button' aria-label={t('panel.removeEntry')} onClick={() => commit(stable.filter((_, position) => position !== index))}>
            <Icon.Close />
          </button>
        </div>
      ))}
      <button type='button' className='Workflow_Ghost small' onClick={() => commit([...stable, { port: newEntryPort(stable.map((entry) => entry.port)), name: '', op: 'equals', compare: '' }])}>
        <Icon.Plus />
        {t('panel.switch.addCase')}
      </button>
    </div>
  );
};

const Node_Params = ({ node, sources, emailSources, options, workflowAgent, onChange }: Node_Params_Props) => {
  const { t } = useTranslation('workflows');
  const config = node.config;
  const text = (key: string) => configString(config, key);
  const set = (patch: WorkflowNodeConfig) => onChange({ ...node, config: { ...config, ...patch } });
  const field = (key: string) => `workflow-${node.id}-${key}`;
  const everyLabel = (minutes: number) => (minutes < 60 ? t('trigger.everyMinutes', { count: minutes }) : t('trigger.everyHours', { count: minutes / 60 }));
  const accountOptions = options.gmailAccounts.map((account) => ({ value: account.id, label: account.label }));
  const agentOptions = options.agents.map((agent) => ({ value: agent.key, label: agent.name }));
  const project = options.projects.find((item) => item.id === text('projectId'));
  const opOptions = CONDITION_OPS.map((value) => ({ value, label: t(`panel.if.ops.${value}`) }));
  const template = (key: string, label: string, rows = 3, hint?: string, placeholder?: string) => (
    <Template_Field id={field(key)} label={label} value={text(key)} onChange={(value) => set({ [key]: value })} sources={sources} rows={rows} hint={hint} placeholder={placeholder} />
  );
  const numberInput = (key: string, fallback: number, min: number, max?: number) => (
    <Global_Input
      id={field(key)}
      type='number'
      min={String(min)}
      max={max === undefined ? undefined : String(max)}
      value={config[key] === undefined ? String(fallback) : text(key)}
      onChange={(event) => set({ [key]: event.target.value === '' ? '' : Number(event.target.value) })}
    />
  );
  const docs = (hint: string) => (
    <Field label={t('panel.docs')} hint={hint}>
      <Docs_Picker docs={options.docs} selected={configList(config, 'docIds')} onChange={(docIds) => set({ docIds })} />
    </Field>
  );
  const condition = () => (
    <>
      <Field label={t('panel.if.op')}>
        <Global_Dropdown value={text('op') || 'equals'} onChange={(op) => set({ op })} options={opOptions} />
      </Field>
      {!NO_COMPARE_OPS.includes(text('op')) && (
        <Field label={t('panel.if.compare')} hint={t('panel.if.compareHint')} id={field('compare')}>
          <Global_Input id={field('compare')} value={text('compare')} onChange={(event) => set({ compare: event.target.value })} />
        </Field>
      )}
    </>
  );

  const renderTrigger = () => (
    <>
      <Field label={t('panel.trigger.mode')}>
        <Segmented
          options={['manual', 'interval', 'schedule', 'gmail'].map((value) => ({ value, label: t(`panel.trigger.${value}`) }))}
          value={text('mode') || 'manual'}
          onChange={(mode) =>
            set({
              mode,
              repeat: config.repeat ?? 'DAILY',
              time: config.time ?? '08:00',
              query: config.query ?? 'in:inbox',
              pollMinutes: config.pollMinutes ?? 5,
              everyMinutes: config.everyMinutes ?? 30,
              ...(mode === 'gmail' ? { batch: config.batch ?? false, skipOwn: config.skipOwn ?? true } : {}),
            })
          }
        />
      </Field>
      {config.mode === 'interval' && (
        <Field label={t('panel.trigger.every')} hint={t('panel.trigger.everyHint')}>
          <Global_Dropdown value={String(config.everyMinutes ?? 30)} onChange={(value) => set({ everyMinutes: Number(value) })} options={EVERY.map((value) => ({ value: String(value), label: everyLabel(value) }))} />
        </Field>
      )}
      {config.mode === 'schedule' && (
        <>
          <Field label={t('panel.trigger.repeat')}>
            <Global_Dropdown value={text('repeat') || 'DAILY'} onChange={(value) => set({ repeat: value })} options={REPEATS.map((value) => ({ value, label: t(`schedules:repeat.${value}`) }))} />
          </Field>
          {config.repeat === 'ONCE' ? (
            <Field label={t('panel.trigger.date')} id={field('runAt')}>
              <Global_Input id={field('runAt')} type='datetime-local' value={toLocalInput(text('runAt'))} onChange={(event) => set({ runAt: event.target.value ? new Date(event.target.value).toISOString() : '' })} />
            </Field>
          ) : (
            <Field label={t('panel.trigger.time')} hint={t('panel.trigger.timeHint')} id={field('time')}>
              <Global_Input id={field('time')} type='time' value={text('time')} onChange={(event) => set({ time: event.target.value })} />
            </Field>
          )}
          {config.repeat === 'WEEKLY' && (
            <Field label={t('panel.trigger.weekday')}>
              <Global_Dropdown value={String(config.weekday ?? 1)} onChange={(value) => set({ weekday: Number(value) })} options={WEEKDAYS.map((value) => ({ value, label: t(`schedules:weekdays.${value}`) }))} />
            </Field>
          )}
          {config.repeat === 'MONTHLY' && (
            <Field label={t('panel.trigger.monthDay')} id={field('monthDay')}>
              {numberInput('monthDay', 1, 1, 31)}
            </Field>
          )}
        </>
      )}
      {config.mode === 'gmail' && (
        <>
          <Field label={t('panel.gmail.accounts')} hint={t('panel.gmail.accountsHint')}>
            <Toggle_Chips options={accountOptions} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} />
          </Field>
          <Field label={t('panel.trigger.gmailQuery')} hint={t('panel.trigger.gmailQueryHint')} id={field('query')}>
            <Global_Input id={field('query')} value={text('query')} onChange={(event) => set({ query: event.target.value })} placeholder={t('panel.trigger.gmailQueryPlaceholder')} />
          </Field>
          <Field label={t('panel.trigger.pollMinutes')} hint={t('panel.trigger.pollMinutesHint')} id={field('pollMinutes')}>
            {numberInput('pollMinutes', 5, 1, 60)}
          </Field>
          <Check_Field id={field('batch')} label={t('panel.trigger.batch')} hint={t('panel.trigger.batchHint')} checked={config.batch === true} onChange={(batch) => set({ batch })} />
          <Check_Field id={field('skipOwn')} label={t('panel.trigger.skipOwn')} hint={t('panel.trigger.skipOwnHint')} checked={config.skipOwn !== false} onChange={(skipOwn) => set({ skipOwn })} />
        </>
      )}
    </>
  );

  const renderGmail = () => {
    const operation = gmailOperation(config.operation);
    const fields = operation.fields;
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={GMAIL_GROUPS.flatMap((group) =>
              GMAIL_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`gmailGroups.${group}`)} · ${t(`gmailOps.${item.op}`)}` })),
            )}
            maxVisibleOptions={8}
          />
        </Field>
        {fields.includes('accounts') && (
          <Field label={t('panel.gmail.accounts')} hint={t(operation.op === 'rules.run' ? 'panel.gmail.rulesHint' : 'panel.gmail.accountsHint')}>
            <Toggle_Chips options={accountOptions} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} />
          </Field>
        )}
        {fields.includes('account') && (
          <Field label={t('panel.gmail.from')}>
            <Global_Dropdown value={configList(config, 'accountIds')[0] ?? ''} onChange={(value) => set({ accountIds: [value] })} options={accountOptions} placeholder={t('panel.gmail.chooseAccount')} />
          </Field>
        )}
        {fields.includes('messages') && (
          <Field label={t('panel.gmail.messages')} hint={t('panel.gmail.messagesHint')} id={field('messages')}>
            {emailSources.length > 0 && (
              <div className='Workflow_Chips'>
                {emailSources.map((source) => (
                  <button key={source.token} type='button' className={text('messages') === source.token ? 'on' : ''} onClick={() => set({ messages: source.token })}>
                    {source.label}
                  </button>
                ))}
              </div>
            )}
            <Global_Input id={field('messages')} value={text('messages')} onChange={(event) => set({ messages: event.target.value })} placeholder='{{quando.email}}' />
          </Field>
        )}
        {fields.includes('scope') && (
          <Field label={t('panel.gmail.scope')}>
            <Global_Dropdown value={text('scope') || 'today'} onChange={(value) => set({ scope: value })} options={SCOPES.map((value) => ({ value, label: t(`panel.gmail.scopes.${value}`) }))} />
          </Field>
        )}
        {fields.includes('query') && config.scope === 'query' && template('query', t('panel.gmail.query'), 1, t('panel.gmail.queryHint'), t('panel.gmail.queryPlaceholder'))}
        {fields.includes('max') && (
          <div className='Workflow_Row'>
            <Field label={t('panel.gmail.max')} id={field('max')}>
              {numberInput('max', 40, 1, 100)}
            </Field>
            <Field label={t('panel.gmail.full')}>
              <Segmented options={[{ value: 'no', label: t('panel.gmail.preview') }, { value: 'yes', label: t('panel.gmail.fullText') }]} value={config.full === true ? 'yes' : 'no'} onChange={(value) => set({ full: value === 'yes' })} />
            </Field>
          </div>
        )}
        {fields.includes('label') && template('label', t('panel.gmail.label'), 1, t('panel.gmail.labelHint'), t('panel.gmail.labelPlaceholder'))}
        {fields.includes('to') && template('to', t('panel.gmail.to'), 1)}
        {fields.includes('cc') && template('cc', t('panel.gmail.cc'), 1)}
        {fields.includes('subject') && template('subject', t('panel.gmail.subject'), 1)}
        {fields.includes('text') && template('text', t('panel.gmail.text'), 6, operation.op === 'message.reply' ? t('panel.gmail.replyHint') : undefined)}
        {operation.write && <p className='Workflow_Warning'>{t('panel.gmail.writeWarning')}</p>}
      </>
    );
  };

  const renderAi = () => {
    const task = text('task') || 'text';
    return (
      <>
        <Field label={t('panel.ai.task')}>
          <Segmented
            options={['text', 'classify', 'extract'].map((value) => ({ value, label: t(`aiTasks.${value}`) }))}
            value={task}
            onChange={(value) =>
              set({
                task: value,
                ...(value === 'classify' && !config.categories ? { categories: [{ port: newEntryPort([]), name: '', description: '' }] } : {}),
                ...(value === 'extract' && !config.fields ? { fields: [{ port: newEntryPort([]), name: '', description: '' }] } : {}),
              })
            }
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.ai.${task}Hint`)}</p>
        {task !== 'text' && template('input', t('panel.ai.input'), 2, t('panel.ai.inputHint'), '{{quando.text}}')}
        {task === 'classify' && (
          <Field label={t('panel.ai.categories')} hint={t('panel.ai.categoriesHint')}>
            <Entries_Editor id={field('categories')} entries={namedEntries(config, 'categories')} nameLabel={t('panel.ai.categoryName')} descriptionLabel={t('panel.ai.categoryDescription')} addLabel={t('panel.ai.addCategory')} onChange={(categories) => set({ categories })} />
          </Field>
        )}
        {task === 'extract' && (
          <Field label={t('panel.ai.fields')} hint={t('panel.ai.fieldsHint')}>
            <Entries_Editor id={field('fields')} entries={namedEntries(config, 'fields')} nameLabel={t('panel.ai.fieldName')} descriptionLabel={t('panel.ai.fieldDescription')} addLabel={t('panel.ai.addField')} onChange={(fields) => set({ fields })} />
          </Field>
        )}
        {template('prompt', task === 'text' ? t('panel.ai.prompt') : t('panel.ai.extraPrompt'), task === 'text' ? 6 : 3, task === 'text' ? t('panel.agent.promptHint') : undefined, task === 'text' ? t('panel.agent.promptPlaceholder') : undefined)}
        {task === 'text' && (
          <Field label={t('panel.agent.question')} hint={t('panel.agent.questionHint')} id={field('question')}>
            <Global_Input id={field('question')} value={text('question')} onChange={(event) => set({ question: event.target.value })} placeholder={t('panel.agent.questionPlaceholder')} />
          </Field>
        )}
        {docs(t('panel.agent.docsHint'))}
      </>
    );
  };

  const renderType = () => {
    switch (node.type) {
      case 'trigger':
        return renderTrigger();
      case 'gmail':
        return renderGmail();
      case 'ai':
        return renderAi();
      case 'agent':
        return (
          <>
            <Field label={t('panel.agent.agent')} hint={t('panel.agent.agentHint')}>
              <Global_Dropdown
                value={text('agentKey')}
                onChange={(value) => set({ agentKey: value })}
                options={[{ value: '', label: workflowAgent ? t('panel.agent.workflowAgent', { name: options.agents.find((agent) => agent.key === workflowAgent)?.name ?? workflowAgent }) : t('panel.agent.chooseAgent') }, ...agentOptions]}
              />
            </Field>
            {template('prompt', t('panel.agent.prompt'), 7, t('panel.agent.promptHint'), t('panel.agent.promptPlaceholder'))}
            <Field label={t('panel.agent.question')} hint={t('panel.agent.questionHint')} id={field('question')}>
              <Global_Input id={field('question')} value={text('question')} onChange={(event) => set({ question: event.target.value })} placeholder={t('panel.agent.questionPlaceholder')} />
            </Field>
            {docs(t('panel.agent.docsHint'))}
          </>
        );
      case 'if':
        return (
          <>
            {template('value', t('panel.if.value'), 2)}
            {condition()}
          </>
        );
      case 'forEach':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.forEach.hint', { item: `{{${node.id}.item}}`, index: `{{${node.id}.index}}` })}</p>
            {template('items', t('panel.forEach.items'), 1, t('panel.forEach.itemsHint'), '{{gmail.emails}}')}
            <Field label={t('panel.forEach.max')} hint={t('panel.forEach.maxHint')} id={field('max')}>
              {numberInput('max', 50, 1, 100)}
            </Field>
          </>
        );
      case 'filter':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.filter.hint')}</p>
            {template('items', t('panel.filter.items'), 1, t('panel.filter.itemsHint'), '{{gmail.emails}}')}
            <Field label={t('panel.filter.field')} hint={t('panel.filter.fieldHint')} id={field('field')}>
              <Global_Input id={field('field')} value={text('field')} onChange={(event) => set({ field: event.target.value })} placeholder={t('panel.filter.fieldPlaceholder')} />
            </Field>
            {condition()}
          </>
        );
      case 'switch':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.switch.hint')}</p>
            {template('value', t('panel.if.value'), 2)}
            <Field label={t('panel.switch.cases')} hint={t('panel.switch.casesHint')}>
              <Cases_Editor id={field('cases')} cases={caseEntries(config)} onChange={(cases) => set({ cases })} />
            </Field>
          </>
        );
      case 'stop':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.stop.hint')}</p>
            <Field label={t('panel.stop.status')}>
              <Segmented options={['done', 'failed'].map((value) => ({ value, label: t(`panel.stop.${value}`) }))} value={text('status') || 'done'} onChange={(status) => set({ status })} />
            </Field>
            {template('message', t('panel.stop.message'), 2)}
          </>
        );
      case 'notify':
        return (
          <>
            {template('title', t('panel.message.title'), 1)}
            {template('message', t('panel.message.message'), 6)}
          </>
        );
      case 'chat':
        return (
          <>
            {template('title', t('panel.message.title'), 1)}
            {template('message', t('panel.message.message'), 6)}
            <Field label={t('panel.chat.conversation')} hint={t('panel.chat.conversationHint')}>
              <Segmented options={['new', 'same'].map((value) => ({ value, label: t(`panel.chat.${value}`) }))} value={text('conversation') || 'new'} onChange={(conversation) => set({ conversation })} />
            </Field>
          </>
        );
      case 'todo':
        return (
          <>
            <Field label={t('panel.todo.list')}>
              <Global_Dropdown value={text('listId')} onChange={(listId) => set({ listId })} options={options.todoLists.map((list) => ({ value: list.id, label: list.name }))} placeholder={t('panel.todo.chooseList')} />
            </Field>
            {template('title', t('panel.message.title'), 1)}
            {template('notes', t('panel.todo.notes'), 4)}
          </>
        );
      case 'board':
        return (
          <>
            <Field label={t('panel.board.project')}>
              <Global_Dropdown value={text('projectId')} onChange={(projectId) => set({ projectId, stateId: '' })} options={options.projects.map((item) => ({ value: item.id, label: item.name }))} placeholder={t('panel.board.chooseProject')} />
            </Field>
            {project && (
              <Field label={t('panel.board.state')}>
                <Global_Dropdown value={text('stateId')} onChange={(stateId) => set({ stateId })} options={[{ value: '', label: t('panel.board.firstState') }, ...project.states.map((state) => ({ value: state.id, label: state.name }))]} />
              </Field>
            )}
            <Field label={t('panel.board.assignee')} hint={t('panel.board.assigneeHint')}>
              <Global_Dropdown value={text('assignee')} onChange={(assignee) => set({ assignee })} options={[{ value: '', label: t('panel.board.nobody') }, { value: 'user', label: t('panel.board.me') }, ...agentOptions]} />
            </Field>
            {template('title', t('panel.message.title'), 1)}
            {template('description', t('panel.board.description'), 4)}
          </>
        );
      case 'wait':
        return (
          <div className='Workflow_Row'>
            <Field label={t('panel.wait.amount')} id={field('amount')}>
              {numberInput('amount', 10, 1)}
            </Field>
            <Field label={t('panel.wait.unit')}>
              <Global_Dropdown value={text('unit') || 'minutes'} onChange={(unit) => set({ unit })} options={UNITS.map((value) => ({ value, label: t(`panel.wait.units.${value}`) }))} />
            </Field>
          </div>
        );
      default:
        return <p className='Workflow_Warning'>{t('panel.unknownType')}</p>;
    }
  };

  return (
    <div className='Node_Params'>
      {renderType()}
      {node.type !== 'trigger' && node.type !== 'stop' && (
        <div className='Workflow_Row triple'>
          <Field label={t('panel.retries')} hint={t('panel.retriesHint')} id={field('retries')}>
            {numberInput('retries', 0, 0, 5)}
          </Field>
          <Field label={t('panel.retryMinutes')} id={field('retryMinutes')}>
            {numberInput('retryMinutes', 5, 1)}
          </Field>
          <Field label={t('panel.timeout')} hint={t('panel.timeoutHint')} id={field('timeoutMinutes')}>
            {numberInput('timeoutMinutes', defaultTimeout(node.type), 1, 120)}
          </Field>
        </div>
      )}
      <Field label={t('panel.note')} hint={t('panel.noteHint')} id={field('note')}>
        <textarea id={field('note')} className='Workflow_Text' rows={2} value={node.note} onChange={(event) => onChange({ ...node, note: event.target.value })} />
      </Field>
    </div>
  );
};

export default Node_Params;
