import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWorkflowVersions } from '../../../Hooks/Workflows/useWorkflowVersions';
import type { Workflow } from '../../../Hooks/Workflows/workflowTypes';
import * as Icon from '../../../Imports/icons';
import { formatDateTime } from './workflowFormat';

interface Workflow_Versions_Props {
  workflowId: string;
  dirty: boolean;
  onRestored: (workflow: Workflow) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

const Workflow_Versions = ({ workflowId, dirty, onRestored, onError, onClose }: Workflow_Versions_Props) => {
  const { t } = useTranslation('workflows');
  const { versions, loading, error, restoreVersion } = useWorkflowVersions(workflowId, true);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const restore = async (versionId: string) => {
    setRestoring(true);
    const result = await restoreVersion(versionId);
    setRestoring(false);
    setConfirming(null);
    if (typeof result === 'string') onError(result);
    else onRestored(result);
  };

  return (
    <div className='Workflow_Drawer' role='dialog' aria-label={t('versions.title')}>
      <header>
        <span className='Workflow_Drawer_title'>{t('versions.title')}</span>
        <button type='button' className='Workflow_Drawer_close' onClick={onClose} aria-label={t('actions.close')}>
          <Icon.Close />
        </button>
      </header>
      <div className='Workflow_Drawer_body'>
        <p className='Workflow_Panel_Hint'>{t('versions.hint')}</p>
        {dirty && <p className='Workflow_Warning'>{t('versions.dirty')}</p>}
        {loading && <p className='Workflow_Note'>{t('loading')}</p>}
        {error && <p className='Workflow_Note error'>{error}</p>}
        {!loading && !error && versions.length === 0 && <p className='Workflow_Note'>{t('versions.empty')}</p>}
        <ul className='Workflow_Runs_List'>
          {versions.map((version, index) => (
            <li key={version.id}>
              <div className='Workflow_Version'>
                <span className='Workflow_Runs_Text'>
                  <b>{formatDateTime(version.createdAt)}</b>
                  <span className='Workflow_Muted'>
                    {t('steps', { count: version.nodeCount })} · {version.createdBy === 'user' ? t('versions.byYou') : t('versions.by', { name: version.createdBy })}
                  </span>
                </span>
                {index === 0 ? (
                  <span className='Workflow_Muted'>{t('versions.current')}</span>
                ) : confirming === version.id ? (
                  <span className='Workflow_Version_Actions'>
                    <button type='button' className='Workflow_Solid small' onClick={() => restore(version.id)} disabled={restoring}>
                      {t('versions.confirm')}
                    </button>
                    <button type='button' className='Workflow_Ghost small' onClick={() => setConfirming(null)}>
                      {t('actions.cancel')}
                    </button>
                  </span>
                ) : (
                  <button type='button' className='Workflow_Ghost small' onClick={() => setConfirming(version.id)}>
                    {t('versions.restore')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default Workflow_Versions;
