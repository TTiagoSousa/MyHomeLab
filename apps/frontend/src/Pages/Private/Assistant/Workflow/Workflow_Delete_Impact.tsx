import { useTranslation } from 'react-i18next';
import { useAgentReferences } from '../../../../Hooks/Agent/useAgentReferences';

interface Workflow_Delete_Impact_Props {
  agentId: string;
}

const Workflow_Delete_Impact = ({ agentId }: Workflow_Delete_Impact_Props) => {
  const { t } = useTranslation('assistant');
  const { references, loading, error } = useAgentReferences(agentId);

  if (loading) return <p className='Workflow_Delete_Impact'>{t('workflow.editor.deleteChecking')}</p>;
  if (error) return <p className='Workflow_Delete_Impact error'>{error}</p>;
  if (!references.length) return <p className='Workflow_Delete_Impact'>{t('workflow.editor.deleteNothing')}</p>;

  return (
    <div className='Workflow_Delete_Impact'>
      <span>{t('workflow.editor.deleteAffects')}</span>
      <ul>
        {references.map((reference) => (
          <li key={reference.field}>
            <strong>{t(`workflow.editor.deleteFields.${reference.field}`)}</strong> {reference.text}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default Workflow_Delete_Impact;
