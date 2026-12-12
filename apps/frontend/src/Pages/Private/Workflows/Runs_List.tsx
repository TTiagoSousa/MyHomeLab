import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { WorkflowRunListItem } from '../../../Hooks/Workflows/workflowTypes';
import { RUN_FILTERS, formatDateTime, formatDuration } from './workflowFormat';

interface Runs_Filter_Bar_Props {
  filter: string;
  search?: string;
  onFilter: (key: string) => void;
  onSearch?: (value: string) => void;
}

export const Runs_Filter_Bar = ({ filter, search, onFilter, onSearch }: Runs_Filter_Bar_Props) => {
  const { t } = useTranslation('workflows');
  return (
    <div className='Workflow_Runs_Filters'>
      <div className='Workflow_Chips'>
        {RUN_FILTERS.map((item) => (
          <button key={item.key} type='button' aria-pressed={filter === item.key} className={filter === item.key ? 'on' : ''} onClick={() => onFilter(item.key)}>
            {t(`runFilters.${item.key}`)}
          </button>
        ))}
      </div>
      {onSearch && <Global_Input id='workflow-runs-search' value={search ?? ''} onChange={(event) => onSearch(event.target.value)} placeholder={t('runs.search')} ariaLabel={t('runs.search')} />}
    </div>
  );
};

interface Runs_List_Props {
  runs: WorkflowRunListItem[];
  selectedId?: string | null;
  showWorkflow?: boolean;
  onOpen: (run: WorkflowRunListItem) => void;
}

const Runs_List = ({ runs, selectedId, showWorkflow, onOpen }: Runs_List_Props) => {
  const { t } = useTranslation('workflows');
  if (!runs.length) return <p className='Workflow_Note'>{t('runs.empty')}</p>;

  return (
    <ul className='Workflow_Runs_List'>
      {runs.map((run) => {
        const last = run.steps[0];
        return (
          <li key={run.id}>
            <button type='button' aria-current={run.id === selectedId} onClick={() => onOpen(run)}>
              <span className={`Workflow_Status ${run.status.toLowerCase()}`}>{t(`runStatus.${run.status}`)}</span>
              <span className='Workflow_Runs_Text'>
                {showWorkflow && <b>{run.workflow.name}</b>}
                <span className='Workflow_Muted'>
                  {run.status === 'FAILED' && run.error
                    ? run.error
                    : last
                      ? `${last.nodeName}${last.summary ? ` · ${last.summary}` : ''}`
                      : t('run.queued')}
                </span>
              </span>
              {showWorkflow && <span className='Workflow_Muted Workflow_Runs_Project'>{run.workflow.project?.name ?? t('filters.none')}</span>}
              <span className='Workflow_Mono Workflow_Runs_When'>
                {formatDateTime(run.startedAt)}
                <small>{formatDuration(run.startedAt, run.finishedAt)}</small>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

export default Runs_List;
