import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../App_Location_Fields/App_Location_Fields';
import Modal_Shell from '../Modal_Shell/Modal_Shell';
import { MEDIA_APPS, type Media_App_Kind } from '../../../Pages/Private/Apps/mediaApps';

interface Media_App_Account_Modal_Props {
  kind: Media_App_Kind;
  onClose: () => void;
  onSaved: () => void;
  initialUrl?: string;
  initialUsername?: string;
}

const Media_App_Account_Modal = ({ kind, onClose, onSaved, initialUrl = '', initialUsername = '' }: Media_App_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const app = MEDIA_APPS[kind];
  const [displayName, setDisplayName] = useState('');
  const [serverId, setServerId] = useState('');
  const [vmid, setVmid] = useState('');
  const [baseUrl, setBaseUrl] = useState(initialUrl);
  const [apiKey, setApiKey] = useState('');
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const { createMediaAppAccount, loading } = useConnectedAccount();

  const usesLogin = app.auth === 'login';
  const canSave = baseUrl.trim().length > 0 && (usesLogin ? !username.trim() || password.length > 0 : apiKey.trim().length >= 16);

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createMediaAppAccount({
      kind,
      serverConnectionId: serverId || undefined,
      guestVmid: serverId && vmid ? Number(vmid) : undefined,
      displayName: displayName.trim() || undefined,
      baseUrl: baseUrl.trim(),
      ...(usesLogin ? { username: username.trim() || undefined, password: username.trim() ? password : undefined } : { apiKey: apiKey.trim() }),
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('mediaAppModal.title', { app: app.name })}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('mediaAppModal.name')}</label>
        <Global_Input id='media-app-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('mediaAppModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('mediaAppModal.url')}</label>
        <Global_Input id='media-app-account-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={app.urlPlaceholder} />
      </div>

      {usesLogin ? (
        <>
          <div className='Forgejo_Account_Modal_Field'>
            <label>{t('mediaAppModal.username')}</label>
            <Global_Input id='media-app-account-user' value={username} onChange={(e) => setUsername(e.target.value)} autoComplete='off' />
          </div>
          <div className='Forgejo_Account_Modal_Field'>
            <label>{t('mediaAppModal.password')}</label>
            <Global_Input id='media-app-account-password' type='password' value={password} onChange={(e) => setPassword(e.target.value)} autoComplete='new-password' />
            <span className='Forgejo_Account_Modal_Hint'>{t('mediaAppModal.loginHint')}</span>
          </div>
        </>
      ) : (
        <div className='Forgejo_Account_Modal_Field'>
          <label>{t('mediaAppModal.apiKey')}</label>
          <Global_Input id='media-app-account-key' type='password' value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete='off' />
          <span className='Forgejo_Account_Modal_Hint'>{t('mediaAppModal.apiKeyHint', { app: app.name })}</span>
        </div>
      )}

      <div className='Forgejo_Account_Modal_Location'>
        <App_Location_Fields
          serverId={serverId}
          vmid={vmid}
          onChange={(nextServerId, nextVmid) => {
            setServerId(nextServerId);
            setVmid(nextVmid);
          }}
          className='Forgejo_Account_Modal_Location_Fields'
          fieldClassName='Forgejo_Account_Modal_Field'
          errorClassName='Forgejo_Account_Modal_Hint error'
        />
        <span className='Forgejo_Account_Modal_Hint'>{t('apps.account.location.connectHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('mediaAppModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Media_App_Account_Modal;
