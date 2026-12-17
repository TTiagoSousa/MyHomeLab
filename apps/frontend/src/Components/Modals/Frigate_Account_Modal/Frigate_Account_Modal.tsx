import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../App_Location_Fields/App_Location_Fields';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Frigate_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialUrl?: string;
}

const Frigate_Account_Modal = ({ onClose, onSaved, initialUrl = '' }: Frigate_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState('');
  const [serverId, setServerId] = useState('');
  const [vmid, setVmid] = useState('');
  const [baseUrl, setBaseUrl] = useState(initialUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { createFrigateAccount, loading } = useConnectedAccount();

  const canSave = baseUrl.trim().length > 0 && (!username.trim() || password.length > 0);

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createFrigateAccount({
      serverConnectionId: serverId || undefined,
      guestVmid: serverId && vmid ? Number(vmid) : undefined,
      displayName: displayName.trim() || undefined,
      baseUrl: baseUrl.trim(),
      username: username.trim() || undefined,
      password: username.trim() ? password : undefined,
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('frigateModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('frigateModal.name')}</label>
        <Global_Input id='frigate-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('frigateModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('frigateModal.url')}</label>
        <Global_Input id='frigate-account-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t('frigateModal.urlPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>{t('frigateModal.urlHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('frigateModal.username')}</label>
        <Global_Input id='frigate-account-user' value={username} onChange={(e) => setUsername(e.target.value)} autoComplete='off' />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('frigateModal.password')}</label>
        <Global_Input id='frigate-account-password' type='password' value={password} onChange={(e) => setPassword(e.target.value)} disabled={!username.trim()} autoComplete='new-password' />
        <span className='Forgejo_Account_Modal_Hint'>{t('frigateModal.passwordHint')}</span>
      </div>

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
          {t('frigateModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Frigate_Account_Modal;
