import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useWorkflows } from '../../../Hooks/Workflows/useWorkflows';
import { useWorkflowRuns } from '../../../Hooks/Workflows/useWorkflowRuns';
import { useWorkflowAgenda } from '../../../Hooks/Workflows/useWorkflowAgenda';
import { useBoardProjects } from '../../../Hooks/Board/useBoardProjects';
import { useAlert } from '../../../Contexts/Alert_Context';
import type { WorkflowAgendaItem, WorkflowProjectRef } from '../../../Hooks/Workflows/workflowTypes';
import Runs_List, { Runs_Filter_Bar } from './Runs_List';
import { RUN_FILTERS, formatDateTime, triggerLabel } from './workflowFormat';
import * as Icon from '../../../Imports/icons';
import Node_Icon from './Node_Icon';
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
  const { workflows, loading, error, createWorkflow } = useWorkflows();
  const { items: agenda, loading: loadingAgenda, error: agendaError } = useWorkflowAgenda();
  const { projects } = useBoardProjects();
  const requestedTab = searchParams.get('tab') as Workflows_Tab | null;
  const tab: Workflows_Tab = requestedTab && TABS.includes(requestedTab) ? requestedTab : 'workflows';
  const project = searchParams.get('project') ?? '';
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

  const create = async () => {
    setCreating(true);
    const result = await createWorkflow({ name: t('newName'), projectId: project && project !== 'none' ? project : null });
    setCreating(false);
    if (typeof result === 'string') {
      setAlert({ open: true, message: result, type: 'error' });
      return;
    }
    navigate(`/MyHomeLab/Workflows/${result.id}`);
  };

  const openAgenda = (item: WorkflowAgendaItem) => {
    if (item.kind === 'schedule') navigate(`/MyHomeLab/Schedules/${item.id}`);
    else if (item.kind === 'wait') navigate(`/MyHomeLab/Workflows/${item.workflowId}?mode=runs&run=${item.id}`);
    else navigate(`/MyHomeLab/Workflows/${item.id}`);
  };

  const agendaWhen = (item: WorkflowAgendaItem) => {
    if (item.kind === 'workflow') return triggerLabel(item.nodes);
    if (item.kind === 'wait') return t('agenda.waiting', { node: item.detail ?? '' });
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

  const visibleWorkflows = workflows.filter((workflow) => inProject(project, workflow.project));
  const visibleAgenda = agenda.filter((item) => inProject(project, item.project));

  return (
    <div className='Workflows_Page'>
      <header className='Workflows_Header'>
        <div className='Right_Side'>
          <span>{t('title')}</span>
        </div>
        <div className='Left_Side'>
          <button type='button' className='Workflow_Solid' onClick={create} disabled={creating}>
            <Icon.Plus />
            <span>{t('actions.new')}</span>
          </button>
        </div>
      </header>
      <p className='Workflows_Intro'>{t('intro')}</p>

      <div className='Workflows_Tabs' role='tablist'>
        {TABS.map((item) => (
          <button key={item} type='button' role='tab' aria-selected={tab === item} className={tab === item ? 'active' : ''} onClick={() => setParam('tab', item === 'workflows' ? '' : item)}>
            {t(`tabs.${item}`)}
          </button>
        ))}
      </div>

      <div className='Workflows_Projects'>
        <button type='button' aria-pressed={!project} className={!project ? 'on' : ''} onClick={() => setParam('project', '')}>{t('filters.all')}</button>
        <button type='button' aria-pressed={project === 'none'} className={project === 'none' ? 'on' : ''} onClick={() => setParam('project', 'none')}>{t('filters.none')}</button>
        {projects.map((item) => (
          <button key={item.id} type='button' aria-pressed={project === item.id} className={project === item.id ? 'on' : ''} onClick={() => setParam('project', item.id)}>
            {item.name}
          </button>
        ))}
      </div>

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
                  <span />
                  <span>{t('list.name')}</span>
                  <span>{t('list.trigger')}</span>
                  <span>{t('list.steps')}</span>
                  <span>{t('list.last')}</span>
                </li>
                {visibleWorkflows.map((workflow) => {
                  const trigger = workflow.nodes.find((node) => node.type === 'trigger');
                  const steps = workflow.nodes.filter((node) => node.type !== 'trigger');
                  return (
                  <li key={workflow.id}>
                    <button type='button' onClick={() => navigate(`/MyHomeLab/Workflows/${workflow.id}${workflow.openRuns > 0 ? '?mode=runs' : ''}`)}>
                      <span className={`Workflows_Dot${workflow.enabled ? ' on' : ''}`} role='img' aria-label={t(workflow.enabled ? 'state.on' : 'state.off')} />
                      <span className='Workflows_Row_Main'>
                        <b>{workflow.name}</b>
                        <span className='Workflow_Muted'>{workflow.project?.name ?? t('filters.none')}</span>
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
                  </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {tab === 'runs' && (
          <>
            <Runs_Filter_Bar filter={runFilter} search={searchText} onFilter={(key) => setParam('runs', key === 'all' ? '' : key)} onSearch={setSearchText} />
            {loadingRuns ? (
              <p className='Workflow_Note'>{t('loading')}</p>
            ) : (
              <Runs_List runs={runs} showWorkflow onOpen={(run) => navigate(`/MyHomeLab/Workflows/${run.workflowId}?mode=runs&run=${run.id}`)} />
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
