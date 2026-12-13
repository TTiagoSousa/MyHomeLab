import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../App_Location_Fields/App_Location_Fields';
import App_Host_Fields, { type App_Host_Value } from '../../App_Location_Fields/App_Host_Fields';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useServers } from '../../../Hooks/Servers/useServers';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Custom_App_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
}

const isWebAddress = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

const Custom_App_Account_Modal = ({ onClose, onSaved }: Custom_App_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [serverId, setServerId] = useState('');
  const [vmid, setVmid] = useState('');
  const [host, setHost] = useState<App_Host_Value>({ hostAccountId: '', resourceUuid: '', resourceName: '' });
  const { connectedAccounts: coolifyAccounts } = useConnectedAccounts('COOLIFY');
  const { servers } = useServers();
  const { createCustomAppAccount, loading } = useConnectedAccount();

  const urlInvalid = baseUrl.trim().length > 0 && !isWebAddress(baseUrl);
  const hostAccount = coolifyAccounts.find((account) => account.id === host.hostAccountId);
  const hostServer = servers.find((server) => server.id === hostAccount?.serverConnectionId);
  const hostLocation = hostServer ? [hostServer.name, hostAccount?.guestVmid != null ? `CT/VM ${hostAccount.guestVmid}` : null].filter(Boolean).join(' · ') : null;
  const located = host.hostAccountId ? !!hostServer : serverId.length > 0;
  const canSave = displayName.trim().length > 0 && isWebAddress(baseUrl) && located;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createCustomAppAccount(
      host.hostAccountId
        ? {
            displayName: displayName.trim(),
            baseUrl: baseUrl.trim(),
            hostAccountId: host.hostAccountId,
            hostResourceUuid: host.resourceUuid || undefined,
            hostResourceName: host.resourceUuid ? host.resourceName || undefined : undefined,
          }
        : {
            displayName: displayName.trim(),
            baseUrl: baseUrl.trim(),
            serverConnectionId: serverId,
            guestVmid: vmid ? Number(vmid) : undefined,
          },
    );
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('customAppModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('customAppModal.name')}</label>
        <Global_Input id='custom-app-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('customAppModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('customAppModal.url')}</label>
        <Global_Input id='custom-app-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t('customAppModal.urlPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>
          {t(urlInvalid ? 'customAppModal.urlInvalid' : 'customAppModal.urlHint')}
        </span>
      </div>

      <div className='Forgejo_Account_Modal_Location'>
        <App_Host_Fields
          accountId=''
          value={host}
          onChange={setHost}
          className='Forgejo_Account_Modal_Location_Fields'
          fieldClassName='Forgejo_Account_Modal_Field'
          errorClassName='Forgejo_Account_Modal_Hint error'
        />
      </div>

      {host.hostAccountId ? (
        <div className='Forgejo_Account_Modal_Location'>
          <span className='Forgejo_Account_Modal_Hint'>
            {hostLocation ? t('customAppModal.hostLocation', { location: hostLocation }) : t('customAppModal.hostWithoutLocation')}
          </span>
        </div>
      ) : (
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
        <span className='Forgejo_Account_Modal_Hint'>{t('customAppModal.locationHint')}</span>
      </div>
      )}

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('customAppModal.save')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Custom_App_Account_Modal;
