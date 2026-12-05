import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useWorkflows } from '../../../../Hooks/Workflows/useWorkflows';
import type { WorkflowSummary } from '../../../../Hooks/Workflows/workflowTypes';

interface Email_Rules_Schedule_Props {
  accountId: string | null;
}

const runsRules = (workflow: WorkflowSummary, accountId: string | null) =>
  workflow.enabled &&
  workflow.nodes.some((node) => {
    if (node.type !== 'gmail' || node.config.operation !== 'rules.run') return false;
    const ids = Array.isArray(node.config.accountIds) ? node.config.accountIds : [];
    return !accountId || ids.length === 0 || ids.includes(accountId);
  });

const Email_Rules_Schedule = ({ accountId }: Email_Rules_Schedule_Props) => {
  const navigate = useNavigate();
  const { t } = useTranslation('email');
  const { workflows, loading } = useWorkflows();

  if (loading) return null;
  const running = workflows.filter((workflow) => runsRules(workflow, accountId));

  return (
    <div className={`EmailRules_schedule${running.length ? '' : ' none'}`}>
      {running.length > 0 ? (
        <>
          <span>{t('schedule.runsBy', { count: running.length })}</span>
          {running.map((workflow) => (
            <button key={workflow.id} type='button' onClick={() => navigate(`/MyHomeLab/Workflows/${workflow.id}`)}>
              {workflow.name}
            </button>
          ))}
        </>
      ) : (
        <>
          <span>{t('schedule.none')}</span>
          <button type='button' onClick={() => navigate('/MyHomeLab/Workflows')}>
            {t('schedule.create')}
          </button>
        </>
      )}
    </div>
  );
};

export default Email_Rules_Schedule;
