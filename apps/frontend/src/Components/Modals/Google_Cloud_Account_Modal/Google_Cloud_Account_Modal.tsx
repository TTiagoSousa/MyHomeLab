import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import './Google_Cloud_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import Modal_Shell from '../Modal_Shell/Modal_Shell';
import type { GoogleCloudScope } from '../../../Hooks/ConnectedAccount/useGoogleCloudStatus';

interface Google_Cloud_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialName?: string;
  initialProject?: string;
  initialScope?: GoogleCloudScope;
  initialAllowDelete?: boolean;
  lockScope?: boolean;
}

const Google_Cloud_Account_Modal = ({ onClose, onSaved, initialName = '', initialProject = '', initialScope = 'account', initialAllowDelete = false, lockScope = false }: Google_Cloud_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState(initialName);
  const [projectId, setProjectId] = useState(initialProject);
  const [serviceAccount, setServiceAccount] = useState('');
  const [scope, setScope] = useState<GoogleCloudScope>(initialScope);
  const [allowDelete, setAllowDelete] = useState(initialAllowDelete);
  const { createGoogleCloudAccount, loading } = useConnectedAccount();

  const canSave = serviceAccount.trim().length >= 100;

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) setServiceAccount(await file.text());
  };

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createGoogleCloudAccount({
      displayName: displayName.trim() || undefined,
      projectId: projectId.trim() || undefined,
      serviceAccount: serviceAccount.trim(),
      scope,
      allowDelete,
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('googleCloudModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label htmlFor='google-cloud-name'>{t('googleCloudModal.name')}</label>
        <Global_Input id='google-cloud-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('googleCloudModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label htmlFor='google-cloud-key'>{t('googleCloudModal.key')}</label>
        <textarea
          id='google-cloud-key'
          className='Google_Cloud_Modal_Key'
          rows={6}
          value={serviceAccount}
          onChange={(e) => setServiceAccount(e.target.value)}
          placeholder='{ "type": "service_account", … }'
          spellCheck={false}
          autoComplete='off'
        />
        <label className='Google_Cloud_Modal_File'>
          <input type='file' accept='application/json,.json' onChange={(e) => void readFile(e)} />
          <span>{t('googleCloudModal.file')}</span>
        </label>
        <span className='Forgejo_Account_Modal_Hint'>{t('googleCloudModal.keyHint')}</span>
      </div>

      {!lockScope && (
        <div className='Forgejo_Account_Modal_Field'>
          <span className='Google_Cloud_Modal_Label'>{t('googleCloudModal.scope')}</span>
          <div className='Google_Cloud_Modal_Scopes' role='radiogroup' aria-label={t('googleCloudModal.scope')}>
            {(['account', 'project'] as const).map((option) => (
              <button key={option} type='button' role='radio' aria-checked={scope === option} className={scope === option ? 'active' : ''} onClick={() => setScope(option)}>
                {t(`googleCloudModal.scopes.${option}`)}
              </button>
            ))}
          </div>
          <span className='Forgejo_Account_Modal_Hint'>{t(`googleCloudModal.scopeHints.${scope}`)}</span>
        </div>
      )}

      <div className='Forgejo_Account_Modal_Field'>
        <label htmlFor='google-cloud-project'>{t(scope === 'account' ? 'googleCloudModal.defaultProject' : 'googleCloudModal.project')}</label>
        <Global_Input id='google-cloud-project' value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder={t('googleCloudModal.projectPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>{t(scope === 'account' ? 'googleCloudModal.defaultProjectHint' : 'googleCloudModal.projectHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label className='Google_Cloud_Modal_Check'>
          <input type='checkbox' checked={allowDelete} onChange={(e) => setAllowDelete(e.target.checked)} />
          <span>{t('googleCloudModal.allowDelete')}</span>
        </label>
        <span className='Forgejo_Account_Modal_Hint'>{t('googleCloudModal.allowDeleteHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('googleCloudModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Google_Cloud_Account_Modal;
