import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GoogleCloudPermissions, GoogleCloudScope, GoogleCloudSettings, GoogleCloudStatus } from '../../../Hooks/ConnectedAccount/useGoogleCloudStatus';

interface Google_Cloud_Access_Props {
  status: GoogleCloudStatus;
  saving: boolean;
  onSave: (settings: GoogleCloudSettings) => Promise<boolean>;
}

const DOTS = { on: 'on', off: 'error', unknown: 'off' } as const;

const PERMISSIONS: (keyof GoogleCloudPermissions)[] = ['view', 'enableApis', 'manageIam', 'deleteProject', 'createProjects', 'billing'];

const Google_Cloud_Access = ({ status, saving, onSave }: Google_Cloud_Access_Props) => {
  const { t } = useTranslation('addons');
  const [scope, setScope] = useState<GoogleCloudScope>(status.scope);
  const [allowDelete, setAllowDelete] = useState(status.allowDelete);
  const changed = scope !== status.scope || allowDelete !== status.allowDelete;

  const mark = (value: boolean | null) => (value === null ? 'unknown' : value ? 'on' : 'off');

  return (
    <div className='Google_Cloud_Box'>
      <div className='Google_Cloud_Box_Head'>
        <span className='Google_Cloud_Box_Title'>{t('apps.googleCloud.access')}</span>
        <button type='button' className='Google_Cloud_Save' onClick={() => void onSave({ scope, allowDelete })} disabled={saving || !changed}>
          {t('apps.googleCloud.saveServers')}
        </button>
      </div>

      <div className='Google_Cloud_Scopes' role='radiogroup' aria-label={t('googleCloudModal.scope')}>
        {(['account', 'project'] as const).map((option) => (
          <button key={option} type='button' role='radio' aria-checked={scope === option} className={scope === option ? 'active' : ''} onClick={() => setScope(option)}>
            {t(`googleCloudModal.scopes.${option}`)}
          </button>
        ))}
      </div>
      <p className='Apps_section_note'>{t(`googleCloudModal.scopeHints.${scope}`)}</p>

      <label className='Google_Cloud_Server'>
        <input type='checkbox' checked={allowDelete} onChange={(e) => setAllowDelete(e.target.checked)} />
        <span className='Google_Cloud_Server_Name'>{t('googleCloudModal.allowDelete')}</span>
      </label>
      <p className='Apps_section_note'>{t('googleCloudModal.allowDeleteHint')}</p>

      <span className='Google_Cloud_Box_Title'>{t('apps.googleCloud.permissionsTitle', { project: status.project.projectId })}</span>
      <ul className='Google_Cloud_Permissions'>
        {PERMISSIONS.map((key) => (
          <li key={key}>
            <span className={`Google_Cloud_Dot ${DOTS[mark(status.permissions[key])]}`} />
            <span>{t(`apps.googleCloud.permissions.${key}`)}</span>
            <span className='Google_Cloud_Soft'>{t(`apps.googleCloud.permissionStates.${mark(status.permissions[key])}`)}</span>
          </li>
        ))}
      </ul>
      <p className='Apps_section_note'>{t('apps.googleCloud.permissionsHint')}</p>

      <span className='Google_Cloud_Box_Title'>{t('apps.googleCloud.projects', { count: status.projects?.length ?? 0 })}</span>
      {status.projectsError && <p className='Google_Cloud_Error'>{t('apps.googleCloud.projectsError', { error: status.projectsError })}</p>}
      {status.projects && (
        <ul className='Google_Cloud_Projects'>
          {status.projects.map((project) => (
            <li key={project.projectId}>
              <span className={`Google_Cloud_Dot ${project.state === 'ACTIVE' ? 'on' : 'off'}`} />
              <span className='Google_Cloud_Server_Name'>{project.displayName && project.displayName !== project.projectId ? `${project.displayName} (${project.projectId})` : project.projectId}</span>
              <span className='Google_Cloud_Soft'>
                {project.projectId === status.project.projectId
                  ? t('apps.googleCloud.defaultProject')
                  : project.state === 'DELETE_REQUESTED'
                    ? t('apps.googleCloud.projectDeleting')
                    : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Google_Cloud_Access;
