import { useTranslation } from 'react-i18next';
import { CALENDAR_EVENT_COLOR_KEYS } from '@myhomelab/shared';
import i18n from '../../../i18n';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { WorkflowNode, WorkflowNodeConfig } from '../../../Hooks/Workflows/workflowTypes';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';
import * as Icon from '../../../Imports/icons';
import {
  CONDITION_OPS,
  GMAIL_GROUPS,
  GMAIL_OPERATIONS,
  PROXMOX_GROUPS,
  PROXMOX_GUEST_STATUSES,
  PROXMOX_OPERATIONS,
  PROXMOX_UPDATE_KINDS,
  UPDATE_OPERATIONS,
  UPDATE_PARTS,
  UPDATE_PROVIDERS,
  proxmoxOperation,
  updateOperation,
  NO_COMPARE_OPS,
  caseEntries,
  configList,
  configString,
  defaultTimeout,
  gmailOperation,
  namedEntries,
  namedValues,
  newEntryPort,
  withEntryPorts,
  type Case_Entry,
  type Named_Entry,
  type Value_Entry,
} from './nodeCatalog';
import { OPENGYM_GROUPS, OPENGYM_OPERATIONS, openGymOperation } from './openGymCatalog';
import { TREK_GROUPS, TREK_OPERATIONS, trekOperation } from './trekCatalog';
import { ADGUARD_GROUPS, ADGUARD_OPERATIONS, adguardOperation } from './adguardCatalog';
import { NEXTCLOUD_GROUPS, NEXTCLOUD_OPERATIONS, NEXTCLOUD_UPDATE_GROUPS, nextcloudOperation } from './nextcloudCatalog';
import { FORGEJO_GROUPS, FORGEJO_OPERATIONS, forgejoOperation } from './forgejoCatalog';
import { DISPATCHARR_GROUPS, DISPATCHARR_OPERATIONS, dispatcharrOperation } from './dispatcharrCatalog';
import { GAMETRACKER_GROUPS, GAMETRACKER_OPERATIONS, gameTrackerOperation } from './gametrackerCatalog';
import { IMMICH_GROUPS, IMMICH_OPERATIONS, immichOperation } from './immichCatalog';
import { STIRLING_GROUPS, STIRLING_OPERATIONS, stirlingOperation } from './stirlingCatalog';
import { CLICKHOUSE_GROUPS, CLICKHOUSE_OPERATIONS, clickhouseOperation } from './clickhouseCatalog';
import { NGINX_GROUPS, NGINX_OPERATIONS, nginxOperation } from './nginxCatalog';
import { PBS_GROUPS, PBS_OPERATIONS, pbsOperation } from './pbsCatalog';
import { FRIGATE_GROUPS, FRIGATE_OPERATIONS, frigateOperation } from './frigateCatalog';
import { JELLYFIN_GROUPS, JELLYFIN_OPERATIONS, jellyfinOperation } from './jellyfinCatalog';
import { MEDIA_APP_OPERATIONS, mediaAppKind, mediaAppOperation } from './mediaAppCatalog';
import { MEDIA_APPS, MEDIA_APP_KINDS } from '../Apps/mediaApps';
import { GITEA_MIRROR_GROUPS, GITEA_MIRROR_OPERATIONS, giteaMirrorOperation } from './giteaMirrorCatalog';
import { ZIGBEE_DONGLE_GROUPS, ZIGBEE_DONGLE_OPERATIONS, zigbeeDongleOperation } from './zigbeeDongleCatalog';
import { NETBIRD_GROUPS, NETBIRD_OPERATIONS, netbirdOperation } from './netbirdCatalog';
import { APP_KINDS, type App_Kind } from '../Apps/appsCatalog';
import { GITHUB_GROUPS, GITHUB_OPERATIONS, GITHUB_RUN_STATUSES, GITHUB_STATES, githubLimit, githubOperation } from './githubCatalog';
import { COOLIFY_GROUPS, COOLIFY_OPERATIONS, coolifyOperation } from './coolifyCatalog';
import Clickhouse_Databases from './Clickhouse_Databases';
import Rules_Doc_Fields from './Rules_Doc_Fields';
import { HA_CONFIG_KINDS, HA_GROUPS, HA_OPERATIONS, HA_PERIODS, HA_REGISTRIES, HA_UPDATE_GROUPS, haOperation } from './homeAssistantCatalog';
import { Account_Picker, Check_Field, Docs_Picker, Field, Segmented, Template_Field, type Data_Source } from './Workflow_Fields';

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
const LATE_LIMITS = [
  { value: '30', key: 'm30' },
  { value: '60', key: 'm60' },
  { value: '180', key: 'm180' },
  { value: '720', key: 'm720' },
  { value: '0', key: 'always' },
];
const ON_FAIL = ['stop', 'continue'];
const BOARD_OPS = ['task.create', 'task.move', 'task.timer'];
const CALENDAR_OPS = ['event.create', 'events.list', 'event.delete'];
const CALENDAR_REPEATS = ['', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const CALENDAR_REMINDERS = ['', '0', '5', '10', '15', '30', '60', '1440'];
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

interface Values_Editor_Props {
  id: string;
  values: Value_Entry[];
  onChange: (values: Value_Entry[]) => void;
}

const Values_Editor = ({ id, values, onChange }: Values_Editor_Props) => {
  const { t } = useTranslation('workflows');
  const update = (index: number, patch: Partial<Value_Entry>) => onChange(values.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));
  return (
    <div className='Workflow_Entries'>
      {values.map((entry, index) => (
        <div key={index} className='Workflow_Entry'>
          <Global_Input id={`${id}-name-${index}`} value={entry.name} onChange={(event) => update(index, { name: event.target.value })} placeholder={t('panel.set.name')} ariaLabel={t('panel.set.name')} />
          <Global_Input id={`${id}-value-${index}`} value={entry.value} onChange={(event) => update(index, { value: event.target.value })} placeholder={t('panel.set.valuePlaceholder', { example: '{{quando.date}}' })} ariaLabel={t('panel.set.value')} />
          <button type='button' className='Workflow_Icon_Button' aria-label={t('panel.removeEntry')} onClick={() => onChange(values.filter((_, position) => position !== index))}>
            <Icon.Close />
          </button>
        </div>
      ))}
      <button type='button' className='Workflow_Ghost small' onClick={() => onChange([...values, { name: '', value: '' }])}>
        <Icon.Plus />
        {t('panel.set.add')}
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

  const githubAccountField = () => (
    <Field label={t('panel.github.account')} hint={t('panel.github.accountHint')}>
      <Global_Dropdown
        value={text('accountId')}
        onChange={(accountId) => set({ accountId })}
        options={[{ value: '', label: t('panel.github.onlyOne') }, ...options.apps.filter((app) => app.provider === 'GITHUB').map((app) => ({ value: app.id, label: app.label }))]}
      />
    </Field>
  );
  const githubRepoField = () => (
    <Field label={t('panel.github.repo')} hint={t('panel.github.repoHint')} id={field('repo')}>
      <Global_Input id={field('repo')} value={text('repo')} onChange={(event) => set({ repo: event.target.value })} placeholder={t('panel.github.repoPlaceholder')} />
    </Field>
  );

  const renderTrigger = () => (
    <>
      <Field label={t('panel.trigger.mode')}>
        <Segmented
          options={['manual', 'interval', 'schedule', 'gmail', 'github', 'column', 'called'].map((value) => ({ value, label: t(`panel.trigger.${value}`) }))}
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
              ...(mode === 'github' ? { accountId: config.accountId ?? '', repo: config.repo ?? '', labels: config.labels ?? '' } : {}),
            })
          }
        />
      </Field>
      {config.mode === 'called' && <p className='Workflow_Panel_Hint'>{t('panel.trigger.calledHint')}</p>}
      {config.mode === 'column' && (
        <>
          <p className='Workflow_Panel_Hint'>{t('panel.trigger.columnHint')}</p>
          {renderColumnPicker(t('panel.trigger.columnField'))}
        </>
      )}
      {config.mode === 'interval' && (
        <Field label={t('panel.trigger.every')} hint={t('panel.trigger.everyHint')}>
          <Global_Dropdown value={String(config.everyMinutes ?? 30)} onChange={(value) => set({ everyMinutes: Number(value) })} options={EVERY.map((value) => ({ value: String(value), label: everyLabel(value) }))} />
        </Field>
      )}
      {config.mode === 'schedule' && (
        <>
          <Field label={t('panel.trigger.repeat')}>
            <Global_Dropdown value={text('repeat') || 'DAILY'} onChange={(value) => set(value === 'WEEKLY' && config.weekday === undefined ? { repeat: value, weekday: 1 } : { repeat: value })} options={REPEATS.map((value) => ({ value, label: t(`schedules:repeat.${value}`) }))} />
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
          {config.repeat !== 'ONCE' && (
            <Field label={t('panel.trigger.maxLate')} hint={t('panel.trigger.maxLateHint')}>
              <Global_Dropdown value={config.maxLateMinutes === undefined ? '30' : String(config.maxLateMinutes)} onChange={(value) => set({ maxLateMinutes: Number(value) })} options={LATE_LIMITS.map((limit) => ({ value: limit.value, label: t(`panel.trigger.maxLateOptions.${limit.key}`) }))} />
            </Field>
          )}
        </>
      )}
      {config.mode === 'gmail' && (
        <>
          <Field label={t('panel.gmail.accounts')} hint={t('panel.gmail.accountsHint')}>
            <Account_Picker key={field('accountIds')} accounts={accountOptions} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} />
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
      {config.mode === 'github' && (
        <>
          <p className='Workflow_Panel_Hint'>{t('panel.trigger.githubHint')}</p>
          {githubAccountField()}
          {githubRepoField()}
          <Field label={t('panel.github.labels')} hint={t('panel.trigger.githubLabelsHint')} id={field('labels')}>
            <Global_Input id={field('labels')} value={text('labels')} onChange={(event) => set({ labels: event.target.value })} placeholder={t('panel.github.labelsPlaceholder')} />
          </Field>
          <Field label={t('panel.trigger.pollMinutes')} hint={t('panel.trigger.pollMinutesHint')} id={field('pollMinutes')}>
            {numberInput('pollMinutes', 5, 1, 60)}
          </Field>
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
          <Field label={t('panel.gmail.accounts')} hint={t(operation.op === 'rules.run' ? 'panel.gmail.rulesHint' : operation.op === 'rules.doc' ? 'panel.gmail.rulesDocHint' : 'panel.gmail.accountsHint')}>
            <Account_Picker key={field('accountIds')} accounts={accountOptions} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} />
          </Field>
        )}
        {operation.op === 'rules.doc' && (
          <Rules_Doc_Fields
            layout={text('docLayout')}
            sectionId={text('docSectionId')}
            accountEmails={accountOptions.filter((account) => configList(config, 'accountIds').length === 0 || configList(config, 'accountIds').includes(account.value)).map((account) => account.label)}
            onChange={set}
          />
        )}
        {fields.includes('account') && (
          <Field label={t('panel.gmail.from')}>
            <Global_Dropdown value={configList(config, 'accountIds')[0] ?? ''} onChange={(value) => set({ accountIds: [value] })} options={accountOptions} placeholder={t('panel.gmail.chooseAccount')} />
          </Field>
        )}
        {fields.includes('messages') && (
          <Field label={t(operation.group === 'threads' ? 'panel.gmail.threads' : 'panel.gmail.messages')} hint={t(operation.group === 'threads' ? 'panel.gmail.threadsHint' : 'panel.gmail.messagesHint')} id={field('messages')}>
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
            {fields.includes('full') && (
              <Field label={t('panel.gmail.full')}>
                <Segmented options={[{ value: 'no', label: t('panel.gmail.preview') }, { value: 'yes', label: t('panel.gmail.fullText') }]} value={config.full === true ? 'yes' : 'no'} onChange={(value) => set({ full: value === 'yes' })} />
              </Field>
            )}
          </div>
        )}
        {fields.includes('drafts') && template('drafts', t('panel.gmail.drafts'), 1, t('panel.gmail.draftsHint'), '{{rascunho.draftId}}')}
        {fields.includes('label') && template('label', t('panel.gmail.label'), 1, t('panel.gmail.labelHint'), t('panel.gmail.labelPlaceholder'))}
        {fields.includes('to') && template('to', t('panel.gmail.to'), 1)}
        {fields.includes('cc') && template('cc', t('panel.gmail.cc'), 1)}
        {fields.includes('subject') && template('subject', t('panel.gmail.subject'), 1)}
        {fields.includes('text') && template('text', t('panel.gmail.text'), 6, operation.op === 'message.reply' || operation.op === 'thread.reply' ? t('panel.gmail.replyHint') : undefined)}
        {fields.includes('waitHours') && (
          <Field label={t('panel.gmail.waitHours')} hint={t('panel.gmail.waitHoursHint')} id={field('waitHours')}>
            {numberInput('waitHours', 24, 1, 720)}
          </Field>
        )}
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

  const renderAgentTools = () => {
    const agent = options.agents.find((item) => item.key === (text('agentKey') || workflowAgent));
    const available = agent?.tools ?? [];
    return (
      <Field label={t('panel.agent.tools')} hint={t(configList(config, 'tools').length ? 'panel.agent.toolsHintSome' : 'panel.agent.toolsHintAll', { count: available.length })}>
        <Docs_Picker docs={[...available.map((tool) => ({ id: tool, title: tool })), ...configList(config, 'tools').filter((tool) => !available.includes(tool)).map((tool) => ({ id: tool, title: t('panel.agent.missingTool', { tool }) }))]} selected={configList(config, 'tools')} onChange={(tools) => set({ tools })} addLabel={t('panel.agent.addTool')} />
      </Field>
    );
  };

  const renderProxmox = () => {
    const operation = proxmoxOperation(config.operation);
    const has = (name: (typeof operation.fields)[number]) => operation.fields.includes(name);
    const serverOptions = options.servers.map((server) => ({ value: server.id, label: server.name }));
    const kinds = configList(config, 'kinds');
    const toggleKind = (kind: string, on: boolean) => set({ kinds: PROXMOX_UPDATE_KINDS.filter((item) => (item === kind ? on : kinds.includes(item))) });
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={PROXMOX_GROUPS.flatMap((group) => PROXMOX_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`proxmoxGroups.${group}`)} · ${t(`proxmoxOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.proxmox.hints.${operation.op}`)}</p>
        {has('server') && (
          <Field label={t('panel.proxmox.server')} hint={t('panel.proxmox.serverHint')}>
            <Global_Dropdown value={text('serverId')} onChange={(serverId) => set({ serverId })} options={[{ value: '', label: t('panel.proxmox.onlyOne') }, ...serverOptions]} />
          </Field>
        )}
        {has('servers') && (
          <Field label={t('panel.proxmox.servers')} hint={operation.group === 'updates' ? t('panel.proxmox.updatesHint') : undefined}>
            <Account_Picker key={field('serverIds')} accounts={serverOptions} selected={configList(config, 'serverIds')} onChange={(serverIds) => set({ serverIds })} textKeys='panel.proxmox' />
          </Field>
        )}
        {has('guest') && template('target', t('panel.proxmox.guest'), 1, t('panel.proxmox.guestHint'), '101')}
        {has('search') && template('search', t('panel.proxmox.search'), 1, t('panel.proxmox.searchHint'))}
        {has('status') && (
          <Field label={t('panel.proxmox.status')}>
            <Segmented options={PROXMOX_GUEST_STATUSES.map((value) => ({ value, label: t(`panel.proxmox.statuses.${value || 'all'}`) }))} value={text('status')} onChange={(status) => set({ status })} />
          </Field>
        )}
        {has('snapshot') && template('snapshot', t('panel.proxmox.snapshot'), 1, t('panel.proxmox.snapshotHint'), 'antes_update')}
        {has('description') && template('description', t('panel.proxmox.description'), 2)}
        {has('storage') && template('storage', t('panel.proxmox.storage'), 1, t('panel.proxmox.storageHint'), 'local')}
        {has('vmids') && (
          <>
            {template('vmids', t('panel.proxmox.vmids'), 1, t('panel.proxmox.vmidsHint'), '101, 102')}
            {template('serverId', t('panel.proxmox.serverId'), 1, t('panel.proxmox.serverIdHint'), '{{cada.item.serverId}}')}
          </>
        )}
        {has('disk') && template('target', t('panel.proxmox.target'), 1, t('panel.proxmox.targetHint'), '{{cada.item}}')}
        {has('growGb') && (
          <Field label={t('panel.proxmox.growGb')} hint={t('panel.proxmox.growGbHint')} id={field('growGb')}>
            {numberInput('growGb', 20, 1, 50)}
          </Field>
        )}
        {has('kinds') && (
          <Field label={t('panel.proxmox.kinds')} hint={t('panel.proxmox.kindsHint')}>
            <>
              {PROXMOX_UPDATE_KINDS.map((kind) => (
                <Check_Field key={kind} id={field(`kind-${kind}`)} label={t(`panel.proxmox.updateKinds.${kind}`)} checked={kinds.includes(kind)} onChange={(on) => toggleKind(kind, on)} />
              ))}
            </>
          </Field>
        )}
        {has('notify') && (
          <Check_Field id={field('notify')} label={t('panel.proxmox.notify')} hint={t('panel.proxmox.notifyHint')} checked={config.notify !== false} onChange={(notify) => set({ notify })} />
        )}
        {operation.write && <p className='Workflow_Warning'>{t('panel.proxmox.writeWarning')}</p>}
      </>
    );
  };

  const renderHomeAssistant = () => {
    const operation = haOperation(config.operation);
    const has = (name: (typeof operation.fields)[number]) => operation.fields.includes(name);
    const accounts = options.apps.filter((app) => app.provider === 'HOME_ASSISTANT');
    const groups = configList(config, 'groups');
    const toggleGroup = (group: string, on: boolean) => set({ groups: HA_UPDATE_GROUPS.filter((item) => (item === group ? on : groups.includes(item))) });
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={HA_GROUPS.flatMap((group) => HA_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`haGroups.${group}`)} · ${t(`haOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.ha.hints.${operation.op}`)}</p>
        <Field label={t('panel.ha.account')} hint={t('panel.ha.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.ha.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {has('domain') && template('domain', t('panel.ha.domain'), 1, t('panel.ha.domainHint'), 'light')}
        {has('search') && template('search', t('panel.ha.search'), 1, t('panel.ha.searchHint'))}
        {has('service') && template('service', t('panel.ha.service'), 1, t('panel.ha.serviceHint'), 'light.turn_on')}
        {has('entity') && template('entityId', t('panel.ha.entity'), 1, t('panel.ha.entityHint'), 'light.sala')}
        {has('entities') && template('entityId', t('panel.ha.entities'), 2, t('panel.ha.entitiesHint'), 'sensor.temperatura, sensor.humidade')}
        {has('optionalEntity') && template('entityId', t('panel.ha.optionalEntity'), 1, t('panel.ha.optionalEntityHint'), 'light.sala')}
        {has('eventType') && template('eventType', t('panel.ha.eventType'), 1, undefined, 'myhomelab_aviso')}
        {has('device') && template('deviceId', t('panel.ha.device'), 1, t('panel.ha.deviceHint'))}
        {has('slug') && template('slug', t('panel.ha.slug'), 1, t('panel.ha.slugHint'), 'core_mosquitto')}
        {has('backup') && template('backupId', t('panel.ha.backup'), 1, t('panel.ha.backupHint'), '{{backups.latest.backupId}}')}
        {has('agent') && template('agentId', t('panel.ha.agent'), 1, t('panel.ha.agentHint'), 'hassio.local')}
        {has('urlPath') && template('urlPath', t('panel.ha.urlPath'), 1, t('panel.ha.urlPathHint'), 'dashboard-casa')}
        {has('kind') && (
          <Field label={t('panel.ha.kind')}>
            <Segmented options={HA_CONFIG_KINDS.map((value) => ({ value, label: t(`panel.ha.kinds.${value}`) }))} value={text('kind') || 'automation'} onChange={(kind) => set({ kind })} />
          </Field>
        )}
        {has('configId') && template('configId', t('panel.ha.configId'), 1, t('panel.ha.configIdHint'))}
        {has('which') && (
          <Field label={t('panel.ha.which')}>
            <Segmented options={HA_REGISTRIES.map((value) => ({ value, label: t(`panel.ha.registries.${value}`) }))} value={text('which') || 'entities'} onChange={(which) => set({ which })} />
          </Field>
        )}
        {(has('hours') || has('days') || has('period')) && (
          <div className='Workflow_Row'>
            {has('hours') && (
              <Field label={t('panel.ha.hours')} id={field('hours')}>
                {numberInput('hours', 24, 1, 2160)}
              </Field>
            )}
            {has('days') && (
              <Field label={t('panel.ha.days')} id={field('days')}>
                {numberInput('days', 7, 1, 365)}
              </Field>
            )}
            {has('period') && (
              <Field label={t('panel.ha.period')}>
                <Global_Dropdown value={text('period') || 'hour'} onChange={(period) => set({ period })} options={HA_PERIODS.map((value) => ({ value, label: t(`panel.ha.periods.${value}`) }))} />
              </Field>
            )}
          </div>
        )}
        {has('template') && template('template', t('panel.ha.template'), 5, t('panel.ha.templateHint'), "{{ states('sensor.temperatura') }}")}
        {has('data') && template('data', t('panel.ha.data'), 4, t('panel.ha.dataHint'), '{"brightness": 120}')}
        {has('changes') && template('changes', t('panel.ha.changes'), 4, t('panel.ha.changesHint'), '{"name": "Luz da sala"}')}
        {has('config') && template('config', t('panel.ha.config'), 8, t('panel.ha.configHint'), '{"alias": "…", "triggers": [], "actions": []}')}
        {has('returnResponse') && <Check_Field id={field('returnResponse')} label={t('panel.ha.returnResponse')} hint={t('panel.ha.returnResponseHint')} checked={config.returnResponse === true} onChange={(returnResponse) => set({ returnResponse })} />}
        {has('groups') && (
          <Field label={t('panel.ha.groups')} hint={t('panel.ha.groupsHint')}>
            <>
              {HA_UPDATE_GROUPS.map((group) => (
                <Check_Field key={group} id={field(`group-${group}`)} label={t(`panel.ha.updateGroups.${group}`)} checked={groups.includes(group)} onChange={(on) => toggleGroup(group, on)} />
              ))}
            </>
          </Field>
        )}
        {operation.write && <p className='Workflow_Warning'>{t(operation.op === 'backup.restore' ? 'panel.ha.restoreWarning' : 'panel.ha.writeWarning')}</p>}
      </>
    );
  };

  const renderTrek = () => {
    const operation = trekOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'TREK');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={TREK_GROUPS.flatMap((group) => TREK_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`trekGroups.${group}`)} · ${t(`trekOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.trek.hints.${operation.op}`)}</p>
        <Field label={t('panel.trek.account')} hint={t('panel.trek.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.trek.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.fields.includes('tool') && template('tool', t('panel.trek.tool'), 1, t('panel.trek.toolHint'), 'get_trip')}
        {operation.fields.includes('arguments') && template('arguments', t('panel.trek.arguments'), 4, t('panel.trek.argumentsHint'), '{"trip_id": 1}')}
        {operation.write && <p className='Workflow_Warning'>{t('panel.trek.writeWarning')}</p>}
      </>
    );
  };

  const renderAdguard = () => {
    const operation = adguardOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'ADGUARD');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={ADGUARD_GROUPS.flatMap((group) => ADGUARD_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`adguardGroups.${group}`)} · ${t(`adguardOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.adguard.hints.${operation.op}`)}</p>
        <Field label={t('panel.adguard.account')} hint={t('panel.adguard.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.adguard.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.adguard.writeWarning')}</p>}
      </>
    );
  };

  const renderForgejo = () => {
    const operation = forgejoOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'FORGEJO');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={FORGEJO_GROUPS.flatMap((group) => FORGEJO_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`forgejoGroups.${group}`)} · ${t(`forgejoOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.forgejo.hints.${operation.op}`)}</p>
        <Field label={t('panel.forgejo.account')} hint={t('panel.forgejo.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.forgejo.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.forgejo.writeWarning')}</p>}
      </>
    );
  };

  const renderDispatcharr = () => {
    const operation = dispatcharrOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'DISPATCHARR');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={DISPATCHARR_GROUPS.flatMap((group) => DISPATCHARR_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`dispatcharrGroups.${group}`)} · ${t(`dispatcharrOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.dispatcharr.hints.${operation.op}`)}</p>
        <Field label={t('panel.dispatcharr.account')} hint={t('panel.dispatcharr.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.dispatcharr.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.dispatcharr.writeWarning')}</p>}
      </>
    );
  };

  const renderNetbird = () => {
    const operation = netbirdOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'NETBIRD');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={NETBIRD_GROUPS.flatMap((group) => NETBIRD_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`netbirdGroups.${group}`)} · ${t(`netbirdOps.${item.op}`)}` })))}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.netbird.hints.${operation.op}`)}</p>
        <Field label={t('panel.netbird.account')} hint={t('panel.netbird.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.netbird.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.op === 'peers.list' && (
          <Field label={t('panel.netbird.filter')}>
            <Global_Dropdown
              value={text('filter') || 'all'}
              onChange={(filter) => set({ filter })}
              options={[
                { value: 'all', label: t('panel.netbird.filterAll') },
                { value: 'online', label: t('panel.netbird.filterOnline') },
                { value: 'offline', label: t('panel.netbird.filterOffline') },
              ]}
            />
          </Field>
        )}
        {operation.op !== 'status.get' && (
          <Field label={t('panel.netbird.groups')} hint={t('panel.netbird.groupsHint')}>
            <Global_Input value={text('groups')} onChange={(event) => set({ groups: event.target.value })} />
          </Field>
        )}
      </>
    );
  };

  const renderZigbeeDongle = () => {
    const operation = zigbeeDongleOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'ZIGBEE_DONGLE');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={ZIGBEE_DONGLE_GROUPS.flatMap((group) => ZIGBEE_DONGLE_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`zigbeeDongleGroups.${group}`)} · ${t(`zigbeeDongleOps.${item.op}`)}` })))}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.zigbeeDongle.hints.${operation.op}`)}</p>
        <Field label={t('panel.zigbeeDongle.account')} hint={t('panel.zigbeeDongle.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.zigbeeDongle.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
      </>
    );
  };

  const renderFrigate = () => {
    const operation = frigateOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'FRIGATE');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={FRIGATE_GROUPS.flatMap((group) => FRIGATE_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`frigateGroups.${group}`)} · ${t(`frigateOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.frigate.hints.${operation.op}`)}</p>
        <Field label={t('panel.frigate.account')} hint={t('panel.frigate.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.frigate.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.frigate.writeWarning')}</p>}
      </>
    );
  };

  const renderMediaApp = () => {
    const operation = mediaAppOperation(config.operation);
    const app = mediaAppKind(config.app);
    const accounts = options.apps.filter((item) => item.provider === app);
    return (
      <>
        <Field label={t('panel.mediaApp.app')}>
          <Global_Dropdown value={app} onChange={(value) => set({ app: value, accountId: '' })} options={MEDIA_APP_KINDS.map((kind) => ({ value: kind, label: MEDIA_APPS[kind].name }))} />
        </Field>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown value={operation.op} onChange={(value) => set({ operation: value })} options={MEDIA_APP_OPERATIONS.map((item) => ({ value: item.op, label: t(`mediaAppOps.${item.op}`, { app: MEDIA_APPS[app].name }) }))} />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.mediaApp.hints.${operation.op}`, { app: MEDIA_APPS[app].name })}</p>
        <Field label={t('panel.mediaApp.account')} hint={t('panel.mediaApp.accountHint', { app: MEDIA_APPS[app].name })}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.mediaApp.onlyOne') }, ...accounts.map((item) => ({ value: item.id, label: item.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.mediaApp.writeWarning')}</p>}
      </>
    );
  };

  const renderJellyfin = () => {
    const operation = jellyfinOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'JELLYFIN');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={JELLYFIN_GROUPS.flatMap((group) => JELLYFIN_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`jellyfinGroups.${group}`)} · ${t(`jellyfinOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.jellyfin.hints.${operation.op}`)}</p>
        <Field label={t('panel.jellyfin.account')} hint={t('panel.jellyfin.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.jellyfin.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.jellyfin.writeWarning')}</p>}
      </>
    );
  };

  const renderGiteaMirror = () => {
    const operation = giteaMirrorOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'GITEA_MIRROR');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={GITEA_MIRROR_GROUPS.flatMap((group) => GITEA_MIRROR_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`giteaMirrorGroups.${group}`)} · ${t(`giteaMirrorOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.giteaMirror.hints.${operation.op}`)}</p>
        <Field label={t('panel.giteaMirror.account')} hint={t('panel.giteaMirror.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.giteaMirror.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.giteaMirror.writeWarning')}</p>}
      </>
    );
  };

  const renderGithub = () => {
    const operation = githubOperation(config.operation);
    const fields = operation.fields;
    const limit = githubLimit(operation.op);
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={GITHUB_GROUPS.flatMap((group) => GITHUB_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`githubGroups.${group}`)} · ${t(`githubOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.github.hints.${operation.op}`)}</p>
        {githubAccountField()}
        {template('repo', t('panel.github.repo'), 1, t('panel.github.repoTemplateHint', { example: '{{quando.repo}}' }), t('panel.github.repoPlaceholder'))}
        {fields.includes('number') && template('number', t('panel.github.number'), 1, t('panel.github.numberHint', { example: '{{quando.number}}' }), '{{quando.number}}')}
        {fields.includes('title') && template('title', t('panel.github.title'), 1)}
        {fields.includes('body') && template('body', t('panel.github.body'), 5, t('panel.github.bodyHint'))}
        {fields.includes('state') && (
          <Field label={t('panel.github.state')}>
            <Global_Dropdown value={text('state') || 'open'} onChange={(state) => set({ state })} options={GITHUB_STATES.map((value) => ({ value, label: t(`panel.github.states.${value}`) }))} />
          </Field>
        )}
        {fields.includes('status') && (
          <Field label={t('panel.github.status')}>
            <Global_Dropdown value={text('status')} onChange={(status) => set({ status })} options={GITHUB_RUN_STATUSES.map((value) => ({ value, label: t(`panel.github.statuses.${value || 'any'}`) }))} />
          </Field>
        )}
        {fields.includes('branch') && template('branch', t('panel.github.branch'), 1, t('panel.github.branchHint'))}
        {fields.includes('labels') && template('labels', t('panel.github.labels'), 1, t('panel.github.labelsHint'), t('panel.github.labelsPlaceholder'))}
        {fields.includes('limit') && (
          <Field label={t('panel.github.limit')} hint={t('panel.github.limitHint', { max: limit.max })} id={field('limit')}>
            {numberInput('limit', limit.fallback, 1, limit.max)}
          </Field>
        )}
        {operation.write && <p className='Workflow_Warning'>{t(operation.op === 'issue.close' ? 'panel.github.closeWarning' : 'panel.github.writeWarning')}</p>}
      </>
    );
  };

  const renderPing = () => {
    const mode = text('mode') || 'server';
    const apps = options.apps.filter((app) => app.serverConnectionId === text('serverId'));
    const provider = configList(config, 'providers')[0] ?? '';
    const providers = [...new Set(options.apps.map((app) => app.provider))].filter((item) => item in APP_KINDS);
    const providerApps = options.apps.filter((app) => app.provider === provider);
    return (
      <>
        <Field label={t('panel.ping.mode')}>
          <Segmented options={['server', 'apps', 'url', 'urls'].map((value) => ({ value, label: t(`panel.ping.modes.${value}`) }))} value={mode} onChange={(value) => set({ mode: value })} />
        </Field>
        {mode === 'server' && (
          <>
            <Field label={t('panel.ping.server')}>
              <Global_Dropdown value={text('serverId')} onChange={(serverId) => set({ serverId, accountIds: [] })} options={options.servers.map((server) => ({ value: server.id, label: server.name }))} placeholder={t('panel.ping.chooseServer')} />
            </Field>
            {text('serverId') && (
              <Field label={t('panel.ping.apps')} hint={t('panel.ping.appsHint')}>
                <Account_Picker key={`${field('accountIds')}-${text('serverId')}`} accounts={apps.map((app) => ({ value: app.id, label: app.label }))} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} textKeys='panel.ping' />
              </Field>
            )}
          </>
        )}
        {mode === 'apps' && (
          <>
            <Field label={t('panel.ping.appKind')} hint={t('panel.ping.appKindHint')}>
              <Global_Dropdown
                value={provider}
                onChange={(value) => set({ providers: value ? [value] : [], accountIds: [] })}
                options={providers.map((value) => ({ value, label: t(`addons:${APP_KINDS[value as App_Kind].titleKey}`) }))}
                placeholder={t('panel.ping.chooseAppKind')}
              />
            </Field>
            {provider && (
              <Field label={t('panel.ping.apps')} hint={t('panel.ping.appsAnywhereHint')}>
                <Account_Picker key={`${field('accountIds')}-${provider}`} accounts={providerApps.map((app) => ({ value: app.id, label: app.label }))} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} textKeys='panel.ping' />
              </Field>
            )}
          </>
        )}
        {mode === 'url' && template('url', t('panel.ping.url'), 1, t('panel.ping.urlHint'), 'https://cloud.example.com')}
        {mode === 'urls' && template('urls', t('panel.ping.urls'), 5, t('panel.ping.urlsHint'), 'https://cloud.example.com\n192.168.1.20:22')}
        <Field label={t('panel.ping.attempts')} hint={t('panel.ping.attemptsHint')}>
          {numberInput('attempts', 2, 1, 5)}
        </Field>
        <Field label={t('panel.ping.retrySeconds')}>
          {numberInput('retrySeconds', 10, 1, 60)}
        </Field>
        {template('title', t('panel.ping.title'), 1, t('panel.ping.titleHint'), '{serviço} em baixo · {servidor}')}
        <Check_Field id={field('notify')} label={t('panel.ping.notify')} hint={t('panel.ping.notifyHint')} checked={config.notify !== false} onChange={(notify) => set({ notify })} />
        <Check_Field id={field('todo')} label={t('panel.ping.todo')} hint={t('panel.ping.todoHint')} checked={config.todo !== false} onChange={(todo) => set({ todo })} />
        {config.todo !== false && (
          <>
            {template('todoList', t('panel.ping.todoList'), 1, t('panel.ping.todoListHint'), 'Servidores')}
            {template('todoParent', t('panel.ping.todoParent'), 1, t('panel.ping.todoParentHint'), 'Serviços em baixo')}
          </>
        )}
        <Check_Field id={field('onlyNew')} label={t('panel.ping.onlyNew')} hint={t('panel.ping.onlyNewHint')} checked={config.onlyNew !== false} onChange={(onlyNew) => set({ onlyNew })} />
        <Check_Field id={field('closeBack')} label={t('panel.ping.closeBack')} hint={t('panel.ping.closeBackHint')} checked={config.closeBack !== false} onChange={(closeBack) => set({ closeBack })} />
      </>
    );
  };

  const renderGameTracker = () => {
    const operation = gameTrackerOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'GAMETRACKER');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={GAMETRACKER_GROUPS.flatMap((group) => GAMETRACKER_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`gametrackerGroups.${group}`)} · ${t(`gametrackerOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.gametracker.hints.${operation.op}`)}</p>
        <Field label={t('panel.gametracker.account')} hint={t('panel.gametracker.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.gametracker.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.gametracker.writeWarning')}</p>}
      </>
    );
  };

  const renderImmich = () => {
    const operation = immichOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'IMMICH');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={IMMICH_GROUPS.flatMap((group) => IMMICH_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`immichGroups.${group}`)} · ${t(`immichOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.immich.hints.${operation.op}`)}</p>
        <Field label={t('panel.immich.account')} hint={t('panel.immich.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.immich.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.immich.writeWarning')}</p>}
      </>
    );
  };

  const renderStirling = () => {
    const operation = stirlingOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'STIRLING_PDF');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={STIRLING_GROUPS.flatMap((group) => STIRLING_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`stirlingGroups.${group}`)} · ${t(`stirlingOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.stirling.hints.${operation.op}`)}</p>
        <Field label={t('panel.stirling.account')} hint={t('panel.stirling.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.stirling.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.stirling.writeWarning')}</p>}
      </>
    );
  };

  const renderClickhouse = () => {
    const operation = clickhouseOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'CLICKHOUSE');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={CLICKHOUSE_GROUPS.flatMap((group) => CLICKHOUSE_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`clickhouseGroups.${group}`)} · ${t(`clickhouseOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.clickhouse.hints.${operation.op}`)}</p>
        <Field label={t('panel.clickhouse.account')} hint={t('panel.clickhouse.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.clickhouse.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.op === 'databases.ping' && <Clickhouse_Databases accountId={text('accountId') || (accounts.length === 1 ? accounts[0].id : undefined)} selected={configList(config, 'databases')} onChange={(databases) => set({ databases })} />}
        {operation.write && <p className='Workflow_Warning'>{t('panel.clickhouse.writeWarning')}</p>}
      </>
    );
  };

  const renderNginx = () => {
    const operation = nginxOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'NGINX_PROXY_MANAGER');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={NGINX_GROUPS.flatMap((group) => NGINX_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`nginxGroups.${group}`)} · ${t(`nginxOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.nginx.hints.${operation.op}`)}</p>
        <Field label={t('panel.nginx.account')} hint={t('panel.nginx.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.nginx.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.nginx.writeWarning')}</p>}
      </>
    );
  };

  const renderCoolify = () => {
    const operation = coolifyOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'COOLIFY');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={COOLIFY_GROUPS.flatMap((group) => COOLIFY_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`coolifyGroups.${group}`)} · ${t(`coolifyOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.coolify.hints.${operation.op}`)}</p>
        <Field label={t('panel.coolify.account')} hint={t('panel.coolify.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.coolify.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.write && <p className='Workflow_Warning'>{t('panel.coolify.writeWarning')}</p>}
      </>
    );
  };

  const renderPbs = () => {
    const operation = pbsOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'PBS');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={PBS_GROUPS.flatMap((group) => PBS_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`pbsGroups.${group}`)} · ${t(`pbsOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.pbs.hints.${operation.op}`)}</p>
        <Field label={t('panel.pbs.account')} hint={t('panel.pbs.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.pbs.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.group === 'server' && (
          <Field label={t('panel.pbs.fullPercent')} hint={t('panel.pbs.fullPercentHint')}>
            {numberInput('fullPercent', 85, 1, 100)}
          </Field>
        )}
        {operation.op === 'backups.check' && (
          <>
            {template('updateId', t('panel.pbs.updateId'), 1, t('panel.pbs.updateIdHint'), '{{pegar.updateId}}')}
            {template('vmid', t('panel.pbs.vmid'), 1, t('panel.pbs.vmidHint'), '105')}
            <Field label={t('panel.pbs.maxAgeHours')} hint={t('panel.pbs.maxAgeHoursHint')}>
              {numberInput('maxAgeHours', 48, 1)}
            </Field>
          </>
        )}
        {operation.write && <p className='Workflow_Warning'>{t('panel.pbs.writeWarning')}</p>}
      </>
    );
  };

  const renderNextcloud = () => {
    const operation = nextcloudOperation(config.operation);
    const accounts = options.apps.filter((app) => app.provider === 'NEXTCLOUD');
    const groups = configList(config, 'groups');
    const toggleGroup = (group: string, on: boolean) => set({ groups: NEXTCLOUD_UPDATE_GROUPS.filter((item) => (item === group ? on : groups.includes(item))) });
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={NEXTCLOUD_GROUPS.flatMap((group) => NEXTCLOUD_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`nextcloudGroups.${group}`)} · ${t(`nextcloudOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.nextcloud.hints.${operation.op}`)}</p>
        <Field label={t('panel.nextcloud.account')} hint={t('panel.nextcloud.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.nextcloud.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {operation.groups && (
          <Field label={t('panel.nextcloud.groups')} hint={t('panel.nextcloud.groupsHint')}>
            <>
              {NEXTCLOUD_UPDATE_GROUPS.map((group) => (
                <Check_Field key={group} id={field(`nextcloud-group-${group}`)} label={t(`panel.nextcloud.updateGroups.${group}`)} checked={groups.includes(group)} onChange={(on) => toggleGroup(group, on)} />
              ))}
            </>
          </Field>
        )}
        {operation.write && <p className='Workflow_Warning'>{t('panel.nextcloud.writeWarning')}</p>}
      </>
    );
  };

  const renderOpenGym = () => {
    const operation = openGymOperation(config.operation);
    const has = (name: (typeof operation.fields)[number]) => operation.fields.includes(name);
    const accounts = options.apps.filter((app) => app.provider === 'OPENGYM');
    return (
      <>
        <Field label={t('panel.gmail.operation')}>
          <Global_Dropdown
            value={operation.op}
            onChange={(value) => set({ operation: value })}
            options={OPENGYM_GROUPS.flatMap((group) => OPENGYM_OPERATIONS.filter((item) => item.group === group).map((item) => ({ value: item.op, label: `${t(`openGymGroups.${group}`)} · ${t(`openGymOps.${item.op}`)}` })))}
            maxVisibleOptions={8}
          />
        </Field>
        <p className='Workflow_Panel_Hint'>{t(`panel.opengym.hints.${operation.op}`)}</p>
        <Field label={t('panel.opengym.account')} hint={t('panel.opengym.accountHint')}>
          <Global_Dropdown value={text('accountId')} onChange={(accountId) => set({ accountId })} options={[{ value: '', label: t('panel.opengym.onlyOne') }, ...accounts.map((app) => ({ value: app.id, label: app.label }))]} />
        </Field>
        {has('search') && template('search', t('panel.opengym.search'), 1, t('panel.opengym.searchHint'), 'bench press')}
        {has('bodyPart') && template('bodyPart', t('panel.opengym.bodyPart'), 1, t('panel.opengym.bodyPartHint'), 'chest')}
        {has('name') && template('name', t('panel.opengym.name'), 1, undefined, 'Peito e ombros')}
        {has('emoji') && template('emoji', t('panel.opengym.emoji'), 1)}
        {has('routine') && template('routine', t('panel.opengym.routine'), 1, t('panel.opengym.routineHint'))}
        {has('optionalRoutine') && template('routine', t('panel.opengym.routine'), 1, t('panel.opengym.optionalRoutineHint'))}
        {has('weekDays') && template('weekDays', t('panel.opengym.weekDays'), 1, t('panel.opengym.weekDaysHint'), '1, 4')}
        {has('exercises') && template('exercises', t('panel.opengym.exercises'), 6, t('panel.opengym.exercisesHint'), '[{"id": "0025", "sets": 3, "reps": 10}]')}
        {(has('days') || has('max')) && (
          <div className='Workflow_Row'>
            {has('days') && (
              <Field label={t('panel.opengym.days')} id={field('days')}>
                {numberInput('days', 30, 1, 3650)}
              </Field>
            )}
            {has('max') && (
              <Field label={t('panel.opengym.max')} id={field('max')}>
                {numberInput('max', 20, 1, 50)}
              </Field>
            )}
          </div>
        )}
        {operation.write && <p className='Workflow_Warning'>{t('panel.opengym.writeWarning')}</p>}
      </>
    );
  };

  const renderUpdateApps = () => {
    const parts = configList(config, 'parts');
    const chosen = parts.length ? parts : ['app'];
    const provider = configList(config, 'providers')[0] ?? '';
    const toggle = (part: string, on: boolean) => {
      const next = on ? [...chosen, part] : chosen.filter((item) => item !== part);
      set({ parts: UPDATE_PARTS.filter((item) => next.includes(item)) });
    };
    return (
      <>
        <Field label={t('panel.update.provider')} hint={t('panel.update.providerHint')}>
          <Global_Dropdown value={provider} onChange={(value) => set({ providers: value ? [value] : [], accountIds: [] })} options={UPDATE_PROVIDERS.map((value) => ({ value, label: t(`panel.update.providers.${value || 'all'}`) }))} />
        </Field>
        <Field label={t('panel.update.apps')}>
          <Account_Picker key={field('accountIds')} accounts={options.apps.filter((app) => !provider || app.provider === provider).map((app) => ({ value: app.id, label: app.label }))} selected={configList(config, 'accountIds')} onChange={(accountIds) => set({ accountIds })} textKeys='panel.update.appsPicker' />
        </Field>
        <Field label={t('panel.update.partsLabel')} hint={t('panel.update.partsHint')}>
          <>
            {UPDATE_PARTS.map((part) => (
              <Check_Field key={part} id={field(`part-${part}`)} label={t(`panel.update.parts.${part}`)} checked={chosen.includes(part)} onChange={(on) => toggle(part, on)} />
            ))}
          </>
        </Field>
      </>
    );
  };

  const renderColumnPicker = (label: string) => (
    <>
      <Field label={t('panel.board.project')}>
        <Global_Dropdown value={text('projectId')} onChange={(projectId) => set({ projectId, stateId: '' })} options={options.projects.map((item) => ({ value: item.id, label: item.name }))} placeholder={t('panel.board.chooseProject')} />
      </Field>
      {project && (
        <Field label={label}>
          <Global_Dropdown value={text('stateId')} onChange={(stateId) => set({ stateId })} options={project.states.map((state) => ({ value: state.id, label: state.name }))} placeholder={t('panel.board.chooseState')} />
        </Field>
      )}
    </>
  );

  const renderUpdate = () => {
    const operation = updateOperation(config.operation);
    const target = text('target') === 'apps' ? 'apps' : 'host';
    return (
      <>
        <Field label={t('panel.update.phase')} hint={t(`panel.update.hints.${operation.op.split('.')[1]}`)}>
          <Global_Dropdown value={operation.op} onChange={(value) => set({ operation: value })} options={UPDATE_OPERATIONS.map((item) => ({ value: item.op, label: t(`updateOps.${item.op}`) }))} />
        </Field>
        {operation.op === 'update.open' && renderUpdateApps()}
        {operation.op === 'update.fromColumn' && renderColumnPicker(t('panel.update.fromColumn'))}
        {operation.op === 'update.hasMore' && renderColumnPicker(t('panel.update.hasMoreColumn'))}
        {['update.open', 'update.fromColumn', 'update.hasMore'].includes(operation.op) ? null : operation.op === 'update.next' ? (
          <>
            <Field label={t('panel.update.target')}>
              <Segmented options={['host', 'apps'].map((value) => ({ value, label: t(`panel.update.targets.${value}`) }))} value={target} onChange={(value) => set({ target: value })} />
            </Field>
            {target === 'host' ? (
              <Field label={t('panel.proxmox.servers')}>
                <Account_Picker key={field('serverIds')} accounts={options.servers.map((server) => ({ value: server.id, label: server.name }))} selected={configList(config, 'serverIds')} onChange={(serverIds) => set({ serverIds })} textKeys='panel.proxmox' />
              </Field>
            ) : (
              renderUpdateApps()
            )}
          </>
        ) : (
          template('updateId', t('panel.update.updateId'), 1, t('panel.update.updateIdHint'), '{{pegar.updateId}}')
        )}
        {operation.op === 'update.ask' && template('question', t('panel.update.question'), 3, t('panel.update.questionHint'))}
        {operation.op === 'update.checks' && (
          <>
            <div className='Workflow_Row'>
              <Field label={t('panel.update.window')} hint={t('panel.update.windowHint')} id={field('window')}>
                <Global_Input id={field('window')} value={text('window')} onChange={(event) => set({ window: event.target.value })} placeholder='02:00-06:00' ariaLabel={t('panel.update.window')} />
              </Field>
              <Field label={t('panel.update.minFreeGb')} hint={t('panel.update.minFreeGbHint')} id={field('minFreeGb')}>
                {numberInput('minFreeGb', 5, 1, 500)}
              </Field>
            </div>
            <Field label={t('panel.update.outsideWindow')} hint={t('panel.update.outsideWindowHint')}>
              <Segmented options={['wait', 'stop'].map((value) => ({ value, label: t(`panel.update.outsideWindowOptions.${value}`) }))} value={config.outsideWindow === 'stop' ? 'stop' : 'wait'} onChange={(value) => set({ outsideWindow: value })} />
            </Field>
            <Check_Field id={field('kernelApproval')} label={t('panel.update.kernelApproval')} hint={t('panel.update.kernelApprovalHint')} checked={config.kernelApproval !== false} onChange={(kernelApproval) => set({ kernelApproval })} />
            <Check_Field id={field('pveApproval')} label={t('panel.update.pveApproval')} checked={config.pveApproval !== false} onChange={(pveApproval) => set({ pveApproval })} />
            <Check_Field id={field('majorApproval')} label={t('panel.update.majorApproval')} checked={config.majorApproval !== false} onChange={(majorApproval) => set({ majorApproval })} />
          </>
        )}
        {['update.checks', 'update.install'].includes(operation.op) && (
          <Field label={t('panel.update.onProblem')} hint={t(operation.op === 'update.checks' ? 'panel.update.onProblemChecksHint' : 'panel.update.onProblemInstallHint')}>
            <Segmented options={['ask', 'fail'].map((value) => ({ value, label: t(`panel.update.onProblemOptions.${value}`) }))} value={config.onProblem === 'fail' ? 'fail' : 'ask'} onChange={(value) => set({ onProblem: value })} />
          </Field>
        )}
        {operation.op === 'update.install' && (
          <Check_Field id={field('notify')} label={t('panel.update.notify')} hint={t('panel.update.notifyHint')} checked={config.notify !== false} onChange={(notify) => set({ notify })} />
        )}
        {['update.study', 'update.ask', 'update.install'].includes(operation.op) && (
          <Field label={t('panel.update.waitHours')} hint={t('panel.update.waitHoursHint')} id={field('waitHours')}>
            {numberInput('waitHours', operation.op === 'update.ask' ? 72 : operation.op === 'update.install' ? 12 : 24, 1, 720)}
          </Field>
        )}
        <p className='Workflow_Note'>{t('panel.update.note')}</p>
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
            {renderAgentTools()}
            <Field label={t('panel.agent.model')} hint={t('panel.agent.modelHint')}>
              <Segmented options={['', 'SONNET', 'OPUS'].map((value) => ({ value, label: t(`panel.agent.models.${value || 'agent'}`) }))} value={text('model')} onChange={(model) => set({ model })} />
            </Field>
            <Field label={t('panel.agent.installs')} hint={t('panel.agent.installsHint')}>
              <Segmented options={['no', 'yes'].map((value) => ({ value, label: t(`panel.agent.installsOptions.${value}`) }))} value={config.installs === true ? 'yes' : 'no'} onChange={(value) => set({ installs: value === 'yes' })} />
            </Field>
          </>
        );
      case 'update':
        return renderUpdate();
      case 'proxmox':
        return renderProxmox();
      case 'homeassistant':
        return renderHomeAssistant();
      case 'opengym':
        return renderOpenGym();
      case 'trek':
        return renderTrek();
      case 'adguard':
        return renderAdguard();
      case 'nextcloud':
        return renderNextcloud();
      case 'forgejo':
        return renderForgejo();
      case 'dispatcharr':
        return renderDispatcharr();
      case 'gametracker':
        return renderGameTracker();
      case 'immich':
        return renderImmich();
      case 'stirling':
        return renderStirling();
      case 'clickhouse':
        return renderClickhouse();
      case 'nginx':
        return renderNginx();
      case 'coolify':
        return renderCoolify();
      case 'pbs':
        return renderPbs();
      case 'frigate':
        return renderFrigate();
      case 'jellyfin':
        return renderJellyfin();
      case 'mediaapp':
        return renderMediaApp();
      case 'giteamirror':
        return renderGiteaMirror();
      case 'github':
        return renderGithub();
      case 'zigbeedongle':
        return renderZigbeeDongle();
      case 'netbird':
        return renderNetbird();
      case 'ping':
        return renderPing();
      case 'doc':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.doc.hint')}</p>
            {template('folder', t('panel.doc.folder'), 1, t('panel.doc.folderHint'), 'Servidores/{{cada.item.server}}/Logs/Disco cheio')}
            {template('title', t('panel.doc.title'), 1)}
            {template('content', t('panel.doc.content'), 6)}
            <Field label={t('panel.doc.mode')} hint={t('panel.doc.modeHint')}>
              <Segmented options={['append', 'new'].map((value) => ({ value, label: t(`panel.doc.modes.${value}`) }))} value={text('mode') || 'append'} onChange={(mode) => set({ mode })} />
            </Field>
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
            <div className='Workflow_Row'>
              <Field label={t('panel.forEach.max')} hint={t('panel.forEach.maxHint')} id={field('max')}>
                {numberInput('max', 50, 1, 100)}
              </Field>
              <Field label={t('panel.forEach.concurrency')} hint={t('panel.forEach.concurrencyHint')} id={field('concurrency')}>
                {numberInput('concurrency', 2, 1, 10)}
              </Field>
            </div>
            <p className='Workflow_Panel_Hint'>{t('panel.forEach.resultsHint', { results: `{{${node.id}.results}}` })}</p>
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
      case 'set':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.set.hint', { example: '{{gmail.emails | count}}' })}</p>
            <Field label={t('panel.set.fields')} hint={t('panel.set.fieldsHint')}>
              <Values_Editor id={field('fields')} values={namedValues(config)} onChange={(fields) => set({ fields })} />
            </Field>
          </>
        );
      case 'merge':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.merge.hint')}</p>
            <Field label={t('panel.merge.mode')}>
              <Segmented options={['all', 'first'].map((value) => ({ value, label: t(`panel.merge.${value}`) }))} value={text('mode') || 'all'} onChange={(mode) => set({ mode })} />
            </Field>
          </>
        );
      case 'subworkflow':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t('panel.subworkflow.hint')}</p>
            <Field label={t('panel.subworkflow.workflow')}>
              <Global_Dropdown value={text('workflowId')} onChange={(workflowId) => set({ workflowId })} options={options.workflows.map((item) => ({ value: item.id, label: item.name }))} placeholder={t('panel.subworkflow.choose')} />
            </Field>
            {template('input', t('panel.subworkflow.input'), 3, t('panel.subworkflow.inputHint'), '{"nome": "{{quando.subject}}"}')}
            <Check_Field id={field('wait')} label={t('panel.subworkflow.wait')} hint={t('panel.subworkflow.waitHint')} checked={config.wait !== false} onChange={(wait) => set({ wait })} />
          </>
        );
      case 'stop':
        return (
          <>
            <p className='Workflow_Panel_Hint'>{t(config.status === 'restart' ? 'panel.stop.restartHint' : 'panel.stop.hint')}</p>
            <Field label={t('panel.stop.status')}>
              <Segmented options={['done', 'failed', 'restart'].map((value) => ({ value, label: t(`panel.stop.${value}`) }))} value={text('status') || 'done'} onChange={(status) => set({ status, ...(status === 'restart' ? { maxRestarts: config.maxRestarts ?? 50 } : {}) })} />
            </Field>
            {config.status === 'restart' ? (
              <Field label={t('panel.stop.maxRestarts')} hint={t('panel.stop.maxRestartsHint')} id={field('maxRestarts')}>
                {numberInput('maxRestarts', 50, 1, 500)}
              </Field>
            ) : (
              template('message', t('panel.stop.message'), 2)
            )}
          </>
        );
      case 'notify': {
        const closing = text('action') === 'close';
        return (
          <>
            <Field label={t('panel.message.action')} hint={t(closing ? 'panel.message.closeHint' : 'panel.message.openHint')}>
              <Segmented options={['open', 'close'].map((value) => ({ value, label: t(`panel.message.actions.${value}`) }))} value={closing ? 'close' : 'open'} onChange={(action) => set({ action })} />
            </Field>
            {closing ? (
              template('dedupeKey', t('panel.message.closeKey'), 1, t('panel.message.closeKeyHint'), 'ha-{{estado.ieee}}')
            ) : (
              <>
                <Field label={t('panel.message.kind')} hint={t('panel.message.kindHint')}>
                  <Segmented options={['notice', 'serviceDown'].map((value) => ({ value, label: t(`panel.message.kinds.${value}`) }))} value={text('kind') || 'notice'} onChange={(kind) => set({ kind })} />
                </Field>
                {template('title', t('panel.message.title'), 1)}
                {template('message', t('panel.message.message'), 6)}
                {template('dedupeKey', t('panel.message.dedupeKey'), 1, t('panel.message.dedupeKeyHint'))}
                <Check_Field id={field('skipIfExists')} label={t('panel.skipIfExists.label')} hint={t('panel.skipIfExists.notify')} checked={config.skipIfExists === true} onChange={(skipIfExists) => set({ skipIfExists })} />
              </>
            )}
          </>
        );
      }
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
      case 'calendar': {
        const operation = CALENDAR_OPS.includes(text('operation')) ? text('operation') : 'event.create';
        return (
          <>
            <Field label={t('panel.calendar.operation')}>
              <Segmented options={CALENDAR_OPS.map((value) => ({ value, label: t(`panel.calendar.ops.${value}`) }))} value={operation} onChange={(value) => set({ operation: value })} />
            </Field>
            {operation === 'event.create' && (
              <>
                {template('calendarName', t('panel.calendar.calendarName'), 1, t('panel.calendar.calendarNameHint'), 'Pessoal')}
                {template('title', t('panel.message.title'), 1)}
                <div className='Workflow_Row'>
                  {template('date', t('panel.calendar.date'), 1, t('panel.calendar.dateHint'), '2026-12-20')}
                  {template('time', t('panel.calendar.time'), 1, t('panel.calendar.timeHint'), '09:00')}
                </div>
                <div className='Workflow_Row'>
                  <Field label={t('panel.calendar.duration')} id={field('durationMinutes')}>
                    {numberInput('durationMinutes', 60, 0, 43200)}
                  </Field>
                  <Field label={t('panel.calendar.reminder')}>
                    <Global_Dropdown value={String(config.reminderMinutes ?? '')} onChange={(value) => set({ reminderMinutes: value === '' ? '' : Number(value) })} options={CALENDAR_REMINDERS.map((value) => ({ value, label: t(`panel.calendar.reminders.${value || 'none'}`) }))} />
                  </Field>
                </div>
                <Field label={t('panel.calendar.repeat')}>
                  <Global_Dropdown value={text('repeat')} onChange={(repeat) => set({ repeat })} options={CALENDAR_REPEATS.map((value) => ({ value, label: t(`panel.calendar.repeats.${value || 'none'}`) }))} />
                </Field>
                {template('location', t('panel.calendar.location'), 1)}
                <div className='Workflow_Row'>
                  {template('tags', t('panel.calendar.tags'), 1, t('panel.calendar.tagsHint'))}
                  <Field label={t('panel.calendar.color')}>
                    <Global_Dropdown value={text('color')} onChange={(color) => set({ color })} options={['', ...CALENDAR_EVENT_COLOR_KEYS].map((value) => ({ value, label: i18n.t(`calendar:colors.${value || 'calendar'}`) }))} />
                  </Field>
                </div>
                {template('notes', t('panel.todo.notes'), 3)}
                {template('dedupeKey', t('panel.calendar.dedupeKey'), 1, t('panel.calendar.dedupeKeyHint'))}
              </>
            )}
            {operation === 'events.list' && (
              <>
                <div className='Workflow_Row'>
                  {template('from', t('panel.calendar.from'), 1, t('panel.calendar.fromHint'), '{{quando.date}}')}
                  <Field label={t('panel.calendar.days')} id={field('days')}>
                    {numberInput('days', 1, 1, 60)}
                  </Field>
                </div>
                {template('calendarName', t('panel.calendar.calendarName'), 1, t('panel.calendar.onlyCalendarHint'))}
              </>
            )}
            {operation === 'event.delete' && template('dedupeKey', t('panel.calendar.dedupeKey'), 1, t('panel.calendar.deleteKeyHint'))}
          </>
        );
      }
      case 'todo':
        return (
          <>
            <Field label={t('panel.todo.listMode')}>
              <Segmented options={['choose', 'name'].map((value) => ({ value, label: t(`panel.todo.listModes.${value}`) }))} value={text('listMode') || 'choose'} onChange={(listMode) => set({ listMode })} />
            </Field>
            {text('listMode') === 'name' ? (
              template('listName', t('panel.todo.listName'), 1, t('panel.todo.listNameHint'), 'Servidores')
            ) : (
              <Field label={t('panel.todo.list')}>
                <Global_Dropdown value={text('listId')} onChange={(listId) => set({ listId })} options={options.todoLists.map((list) => ({ value: list.id, label: list.name }))} placeholder={t('panel.todo.chooseList')} />
              </Field>
            )}
            {template('parent', t('panel.todo.parent'), 1, t('panel.todo.parentHint'), 'Serviços em baixo')}
            {template('title', t('panel.message.title'), 1)}
            {template('notes', t('panel.todo.notes'), 4)}
            {template('dedupeKey', t('panel.todo.dedupeKey'), 1, t('panel.todo.dedupeKeyHint'))}
            <Check_Field id={field('skipIfExists')} label={t('panel.skipIfExists.label')} hint={t('panel.skipIfExists.todo')} checked={config.skipIfExists === true} onChange={(skipIfExists) => set({ skipIfExists })} />
          </>
        );
      case 'board':
        return (
          <>
            <Field label={t('panel.board.operation')}>
              <Segmented options={BOARD_OPS.map((value) => ({ value, label: t(`panel.board.ops.${value.slice(5)}`) }))} value={BOARD_OPS.includes(text('operation')) ? text('operation') : 'task.create'} onChange={(value) => set({ operation: value })} />
            </Field>
            {text('operation') === 'task.timer' ? (
              <>
                {renderColumnPicker(t('panel.board.timerTo'))}
                {template('taskId', t('panel.board.taskId'), 1, t('panel.board.taskIdHint'), '{{pegar.taskId}}')}
                <Field label={t('panel.board.timerWhen')}>
                  <Segmented options={['in', 'at'].map((value) => ({ value, label: t(`panel.board.timerModes.${value}`) }))} value={text('timerMode') === 'at' ? 'at' : 'in'} onChange={(timerMode) => set({ timerMode })} />
                </Field>
                {text('timerMode') === 'at' ? (
                  template('at', t('panel.board.timerAt'), 1, t('panel.board.timerAtHint'), '2026-12-20 09:00')
                ) : (
                  <div className='Workflow_Row'>
                    <Field label={t('panel.wait.amount')} id={field('amount')}>
                      {numberInput('amount', 7, 1)}
                    </Field>
                    <Field label={t('panel.wait.unit')}>
                      <Global_Dropdown value={text('unit') || 'days'} onChange={(unit) => set({ unit })} options={UNITS.map((value) => ({ value, label: t(`panel.wait.units.${value}`) }))} />
                    </Field>
                  </div>
                )}
                <p className='Workflow_Note'>{t('panel.board.timerNote')}</p>
              </>
            ) : text('operation') === 'task.move' ? (
              <>
                {renderColumnPicker(t('panel.board.moveTo'))}
                {template('taskId', t('panel.board.taskId'), 1, t('panel.board.taskIdHint'), '{{pegar.taskId}}')}
                <p className='Workflow_Note'>{t('panel.board.moveNote')}</p>
              </>
            ) : (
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
                <Check_Field id={field('skipIfExists')} label={t('panel.skipIfExists.label')} hint={t('panel.skipIfExists.board')} checked={config.skipIfExists === true} onChange={(skipIfExists) => set({ skipIfExists })} />
              </>
            )}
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
          <Field label={t('panel.retryMinutes')} hint={t('panel.retryMinutesHint')} id={field('retryMinutes')}>
            {numberInput('retryMinutes', 5, 1)}
          </Field>
          <Field label={t('panel.timeout')} hint={t('panel.timeoutHint')} id={field('timeoutMinutes')}>
            {numberInput('timeoutMinutes', defaultTimeout(node.type, node.config.operation), 1, 120)}
          </Field>
        </div>
      )}
      {node.type !== 'trigger' && node.type !== 'stop' && (
        <Field label={t('panel.onFail')} hint={t('panel.onFailHint')}>
          <Global_Dropdown value={text('onFail') || 'stop'} onChange={(onFail) => set({ onFail })} options={ON_FAIL.map((value) => ({ value, label: t(value === 'continue' ? 'panel.onFailContinue' : 'panel.onFailStop') }))} />
        </Field>
      )}
      <Field label={t('panel.note')} hint={t('panel.noteHint')} id={field('note')}>
        <textarea id={field('note')} className='Workflow_Text' rows={2} value={node.note} onChange={(event) => onChange({ ...node, note: event.target.value })} />
      </Field>
    </div>
  );
};

export default Node_Params;
