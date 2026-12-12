import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useWorkflows } from '../../../Hooks/Workflows/useWorkflows';
import { useWorkflowRuns } from '../../../Hooks/Workflows/useWorkflowRuns';
import { useWorkflowAgenda } from '../../../Hooks/Workflows/useWorkflowAgenda';
import { useWorkflowTemplates } from '../../../Hooks/Workflows/useWorkflowTemplates';
import { useBoardProjects } from '../../../Hooks/Board/useBoardProjects';
import { useAlert } from '../../../Contexts/Alert_Context';
import { useWorkflowTags } from '../../../Hooks/Workflows/useWorkflowTags';
import type { WorkflowAgendaItem, WorkflowProjectRef } from '../../../Hooks/Workflows/workflowTypes';
import Workflow_Tags_Modal from '../../../Components/Modals/Workflow_Tags_Modal/Workflow_Tags_Modal';
import Tag_Icon from '../../../Components/Tag_Icon/Tag_Icon';
import Workflows_Filters from './Workflows_Filters';
import { FILTER_KEYS, matchesFilters, onlyProjectFilter, workflowApps, type Filter_Key, type Workflow_Filters } from './workflowFilters';
import Runs_List, { Runs_Filter_Bar } from './Runs_List';
import { RUN_FILTERS, formatDateTime, triggerLabel } from './workflowFormat';
import * as Icon from '../../../Imports/icons';
import Node_Icon from './Node_Icon';
import { readWorkflowFile } from './workflowTransfer';
import './Workflows.scss';

type Workflows_Tab = 'workflows' | 'runs' | 'agenda';
const TABS: Workflows_Tab[] = ['workflows', 'runs', 'agenda'];
const SEARCH_DELAY_MS = 300;

const inProject = (filter: string, project: WorkflowProjectRef | null) =>
  !filter || (filter === 'none' ? !project : project?.id === filter);

const Workflows = () => {
  const { t } = useTranslation('workflows');
  const navigate = useNavigate();
  const { setAlert } = useAlert();
  const [searchParams, setSearchParams] = useSearchParams();
  const { workflows, loading, error, startingId, createWorkflow, importWorkflow, runWorkflow } = useWorkflows();
  const { templates, loading: loadingTemplates, error: templatesError, createFromTemplate } = useWorkflowTemplates();
  const [starting, setStarting] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const { items: agenda, loading: loadingAgenda, error: agendaError } = useWorkflowAgenda();
  const { projects } = useBoardProjects();
  const { tags, saving: savingTag, saveTag, deleteTag } = useWorkflowTags();
  const [managingTags, setManagingTags] = useState(false);
  const requestedTab = searchParams.get('tab') as Workflows_Tab | null;
  const tab: Workflows_Tab = requestedTab && TABS.includes(requestedTab) ? requestedTab : 'workflows';
  const filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? ''])) as Workflow_Filters;
  const project = filters.project;
  const runFilter = searchParams.get('runs') ?? 'all';
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { runs, loading: loadingRuns } = useWorkflowRuns({
    projectId: project || undefined,
    status: RUN_FILTERS.find((item) => item.key === runFilter)?.status,
    q: search,
  });

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const setParam = (name: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(name, value);
    else next.delete(name);
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    FILTER_KEYS.forEach((key) => next.delete(key));
    setSearchParams(next, { replace: true });
    setSearchText('');
  };

  const create = async () => {
    setCreating(true);
    const result = await createWorkflow({ name: t('newName'), projectId: projectForNew });
    setCreating(false);
    if (typeof result === 'string') {
      setAlert({ open: true, message: result, type: 'error' });
      return;
    }
    navigate(`/MyHomeLab/Workflows/${result.id}`);
  };

  const projectForNew = project && project !== 'none' ? project : null;

  const fromTemplate = async (key: string) => {
    setCreating(true);
    const result = await createFromTemplate(key, t(`templates.items.${key}.name`, { defaultValue: templates.find((item) => item.key === key)?.name ?? '' }), projectForNew);
    setCreating(false);
    if (typeof result === 'string') {
      setAlert({ open: true, message: result, type: 'error' });
      return;
    }
    navigate(`/MyHomeLab/Workflows/${result.id}`);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const parsed = await readWorkflowFile(file);
    if (!parsed) {
      setAlert({ open: true, message: t('alerts.importInvalid'), type: 'error' });
      return;
    }
    setCreating(true);
    const result = await importWorkflow(parsed);
    setCreating(false);
    if (typeof result === 'string') {
      setAlert({ open: true, message: result, type: 'error' });
      return;
    }
    setAlert({ open: true, message: t('alerts.imported'), type: 'success' });
    navigate(`/MyHomeLab/Workflows/${result.id}`);
  };

  const openAgenda = (item: WorkflowAgendaItem) => {
    if (item.kind === 'schedule') navigate(`/MyHomeLab/Schedules/${item.id}`);
    else if (item.kind === 'cron') navigate('/MyHomeLab/Apps');
    else if (item.kind === 'wait') navigate(`/MyHomeLab/Workflows/${item.workflowId}?mode=runs&run=${item.id}`);
    else navigate(`/MyHomeLab/Workflows/${item.id}`);
  };

  const agendaWhen = (item: WorkflowAgendaItem) => {
    if (item.kind === 'workflow') return triggerLabel(item.nodes);
    if (item.kind === 'wait') return t('agenda.waiting', { node: item.detail ?? '' });
    if (item.kind === 'cron') return t('agenda.cron', { target: item.detail ?? '' });
    switch (item.repeat) {
      case 'WEEKLY':
        return t('schedules:when.weekly', { day: t(`schedules:weekdays.${item.weekday ?? 1}`), time: item.time });
      case 'MONTHLY':
        return t('schedules:when.monthly', { day: item.monthDay ?? 1, time: item.time });
      case 'ONCE':
        return t('schedules:when.once', { date: formatDateTime(item.at) });
      default:
        return t('schedules:when.daily', { time: item.time });
    }
  };

  const visibleWorkflows = workflows.filter((workflow) => matchesFilters(workflow, filters, search));
  const visibleIds = new Set(workflows.filter((workflow) => matchesFilters(workflow, filters)).map((workflow) => workflow.id));
  const visibleAgenda = agenda.filter((item) =>
    onlyProjectFilter(filters) ? inProject(project, item.project) : item.kind !== 'schedule' && item.kind !== 'cron' && visibleIds.has(item.workflowId ?? item.id),
  );
  const visibleRuns = onlyProjectFilter(filters) ? runs : runs.filter((run) => visibleIds.has(run.workflowId));
  const usedApps = [...new Set(workflows.flatMap(workflowApps))].sort();
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));

  return (
    <div className='Workflows_Page'>
      <header className='Workflows_Header'>
        <div className='Right_Side'>
          <span>{t('title')}</span>
        </div>
        <div className='Left_Side'>
          <button type='button' className='Workflow_Solid' onClick={() => setStarting(!starting)} disabled={creating} aria-expanded={starting}>
            <Icon.Plus />
            <span>{t('actions.new')}</span>
          </button>
        </div>
      </header>
      <p className='Workflows_Intro'>{t('intro')}</p>
      {starting && (
        <section className='Workflows_Templates' aria-label={t('templates.title')}>
          <div className='Workflow_Run_Data_Actions'>
            <button type='button' className='Workflow_Solid small' onClick={create} disabled={creating}>
              {t('templates.blank')}
            </button>
            <button type='button' className='Workflow_Ghost small' onClick={() => importInput.current?.click()} disabled={creating}>
              {t('transfer.import')}
            </button>
            <button type='button' className='Workflow_Ghost small' onClick={() => setStarting(false)}>
              {t('actions.cancel')}
            </button>
            <input
              ref={importInput}
              className='Workflow_File_Input'
              type='file'
              accept='application/json,.json'
              aria-label={t('transfer.import')}
              onChange={(event) => {
                importFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <span className='Workflow_Field_label'>{t('templates.title')}</span>
          {loadingTemplates && <p className='Workflow_Note'>{t('loading')}</p>}
          {templatesError && <p className='Workflow_Note error'>{templatesError}</p>}
          <div className='Workflows_Templates_Grid'>
            {templates.map((template) => (
              <button key={template.key} type='button' onClick={() => fromTemplate(template.key)} disabled={creating}>
                <span className='Workflows_Templates_Icons'>
                  {template.nodes
                    .filter((node, index, all) => all.findIndex((other) => other.type === node.type) === index)
                    .slice(0, 5)
                    .map((node) => (
                      <Node_Icon key={node.id} node={{ ...node, name: '' }} />
                    ))}
                </span>
                <b>{t(`templates.items.${template.key}.name`, { defaultValue: template.name })}</b>
                <small>{t(`templates.items.${template.key}.description`, { defaultValue: template.description })}</small>
              </button>
            ))}
          </div>
          <span className='Workflow_Field_hint'>{t('templates.hint')}</span>
        </section>
      )}

      <div className='Workflows_Tabs' role='tablist'>
        {TABS.map((item) => (
          <button key={item} type='button' role='tab' aria-selected={tab === item} className={tab === item ? 'active' : ''} onClick={() => setParam('tab', item === 'workflows' ? '' : item)}>
            {t(`tabs.${item}`)}
          </button>
        ))}
      </div>

      <Workflows_Filters
        filters={filters}
        search={searchText}
        projects={projects}
        tags={tags}
        apps={usedApps}
        onFilter={(key: Filter_Key, value) => setParam(key, value)}
        onSearch={setSearchText}
        onClear={clearFilters}
        onManageTags={() => setManagingTags(true)}
      />
      {managingTags && <Workflow_Tags_Modal tags={tags} saving={savingTag} onSave={saveTag} onDelete={deleteTag} onClose={() => setManagingTags(false)} />}

      <section className='Workflows_Panel'>
        {tab === 'workflows' && (
          <>
            {loading && <p className='Workflow_Note'>{t('loading')}</p>}
            {!loading && error && <p className='Workflow_Note error'>{error}</p>}
            {!loading && !error && visibleWorkflows.length === 0 && (
              <div className='Workflows_Empty'>
                <span>{t('empty.title')}</span>
                <p>{t('empty.text')}</p>
              </div>
            )}
            {visibleWorkflows.length > 0 && (
              <ul className='Workflows_Rows Workflows_Table'>
                <li className='Workflows_Table_Head' aria-hidden='true'>
                  <span className='Workflows_Table_Cols'>
                    <span>{t('list.state')}</span>
                    <span>{t('list.name')}</span>
                    <span>{t('list.trigger')}</span>
                    <span>{t('list.steps')}</span>
                    <span>{t('list.last')}</span>
                  </span>
                  <span className='Workflows_Run_Space' />
                </li>
                {visibleWorkflows.map((workflow) => {
                  const trigger = workflow.nodes.find((node) => node.type === 'trigger');
                  const steps = workflow.nodes.filter((node) => node.type !== 'trigger');
                  return (
                  <li key={workflow.id}>
                    <button type='button' className='Workflows_Row_Open' onClick={() => navigate(`/MyHomeLab/Workflows/${workflow.id}${workflow.openRuns > 0 ? '?mode=runs' : ''}`)}>
                      <span className={`Workflow_Status Workflows_State${workflow.enabled ? ' on' : ''}`}>{t(workflow.enabled ? 'state.on' : 'state.off')}</span>
                      <span className='Workflows_Row_Main'>
                        <b>{workflow.name}</b>
                        <span className='Workflows_Row_Meta'>
                          <span className='Workflow_Muted'>{workflow.project?.name ?? t('filters.none')}</span>
                          {(workflow.tagIds ?? [])
                            .map((id) => tagsById.get(id))
                            .filter((tag) => tag !== undefined)
                            .map((tag) => (
                              <span key={tag.id} className='Workflows_Tag_Chip'>
                                <Tag_Icon name={tag.icon} size={12} />
                                {tag.name}
                              </span>
                            ))}
                        </span>
                      </span>
                      <span className='Workflows_Trigger'>
                        {trigger && <Node_Icon node={trigger} />}
                        <span>
                          <span className='Workflow_Muted'>{triggerLabel(workflow.nodes)}</span>
                          {workflow.enabled && workflow.nextRunAt && trigger?.config.mode === 'schedule' && (
                            <small>{t('nextRun', { date: formatDateTime(workflow.nextRunAt) })}</small>
                          )}
                        </span>
                      </span>
                      <span className='Workflows_Icons' title={t('steps', { count: steps.length })}>
                        {steps
                          .filter((node, index, all) => all.findIndex((other) => other.type === node.type) === index)
                          .slice(0, 6)
                          .map((node) => (
                            <Node_Icon key={node.id} node={node} />
                          ))}
                        <small>{t('steps', { count: steps.length })}</small>
                      </span>
                      <span className='Workflows_Row_Last'>
                        {workflow.openRuns > 0 && <span className='Workflow_Status running'>{t('openRuns', { count: workflow.openRuns })}</span>}
                        {workflow.lastRun ? (
                          <span className={`Workflow_Status ${workflow.lastRun.status.toLowerCase()}`}>
                            {t(`runStatus.${workflow.lastRun.status}`)} · {formatDateTime(workflow.lastRun.startedAt)}
                          </span>
                        ) : (
                          <span className='Workflow_Muted'>{workflow.createdBy !== 'user' ? t('draftBy', { name: workflow.createdBy }) : t('neverRan')}</span>
                        )}
                      </span>
                    </button>
                    <button type='button' className='Workflows_Run' onClick={() => runWorkflow(workflow.id)} disabled={Boolean(startingId)} aria-label={`${t('actions.runNow')} · ${workflow.name}`}>
                      <Icon.Send />
                      <span>{startingId === workflow.id ? t('actions.starting') : t('actions.runNow')}</span>
                    </button>
                  </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {tab === 'runs' && (
          <>
            <Runs_Filter_Bar filter={runFilter} onFilter={(key) => setParam('runs', key === 'all' ? '' : key)} />
            {loadingRuns ? (
              <p className='Workflow_Note'>{t('loading')}</p>
            ) : (
              <Runs_List runs={visibleRuns} showWorkflow onOpen={(run) => navigate(`/MyHomeLab/Workflows/${run.workflowId}?mode=runs&run=${run.id}`)} />
            )}
          </>
        )}

        {tab === 'agenda' && (
          <>
            <p className='Workflow_Muted'>{t('agenda.intro')}</p>
            {loadingAgenda ? (
              <p className='Workflow_Note'>{t('loading')}</p>
            ) : agendaError ? (
              <p className='Workflow_Note error'>{agendaError}</p>
            ) : visibleAgenda.length === 0 ? (
              <p className='Workflow_Note'>{t('agenda.empty')}</p>
            ) : (
              <ul className='Workflows_Rows'>
                {visibleAgenda.map((item) => (
                  <li key={`${item.kind}-${item.id}`}>
                    <button type='button' onClick={() => openAgenda(item)}>
                      <span className='Workflow_Mono Workflows_Agenda_At'>{formatDateTime(item.at)}</span>
                      <span className='Workflows_Row_Main'>
                        <b>{item.name}</b>
                        <span className='Workflow_Muted'>{item.project?.name ?? t('filters.none')}</span>
                      </span>
                      <span className='Workflow_Muted'>
                        <span className={`Workflow_Tag ${item.kind}`}>{t(`kind.${item.kind}`)}</span> {agendaWhen(item)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
};

export default Workflows;
