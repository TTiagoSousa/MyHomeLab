import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../../Components/App_Location_Fields/App_Location_Fields';
import App_Host_Fields, { type App_Host_Value } from '../../../Components/App_Location_Fields/App_Host_Fields';

interface App_Location_Props {
  account: ConnectedAccount;
  onSaved: () => void;
  hideTitle?: boolean;
}

const savedHost = (account: ConnectedAccount): App_Host_Value => ({
  hostAccountId: account.hostAccountId ?? '',
  resourceUuid: account.hostResourceUuid ?? '',
  resourceName: account.hostResourceName ?? '',
});

const App_Location = ({ account, onSaved, hideTitle }: App_Location_Props) => {
  const { t } = useTranslation('addons');
  const { updateLocation, loading: saving } = useConnectedAccount();
  const [serverId, setServerId] = useState(account.serverConnectionId ?? '');
  const [vmid, setVmid] = useState(account.guestVmid != null ? String(account.guestVmid) : '');
  const [host, setHost] = useState(savedHost(account));
  const [resetCount, setResetCount] = useState(0);

  const initialHost = savedHost(account);
  const hostChanged = host.hostAccountId !== initialHost.hostAccountId || host.resourceUuid !== initialHost.resourceUuid;
  const changed = serverId !== (account.serverConnectionId ?? '') || vmid !== (account.guestVmid != null ? String(account.guestVmid) : '') || hostChanged;

  const changeLocation = (nextServerId: string, nextVmid: string) => {
    setServerId(nextServerId);
    setVmid(nextVmid);
  };

  const reset = () => {
    setServerId(account.serverConnectionId ?? '');
    setVmid(account.guestVmid != null ? String(account.guestVmid) : '');
    setHost(savedHost(account));
    setResetCount(resetCount + 1);
  };

  const save = async () => {
    const hostUpdate = host.hostAccountId
      ? { hostAccountId: host.hostAccountId, hostResourceUuid: host.resourceUuid || null, hostResourceName: host.resourceUuid ? host.resourceName || null : null }
      : { hostAccountId: null };
    const success = await updateLocation(account.id, {
      serverConnectionId: serverId || null,
      guestVmid: serverId && vmid ? Number(vmid) : null,
      ...(hostChanged ? hostUpdate : {}),
    });
    if (success) onSaved();
  };

  return (
    <div className='Apps_location' id='app-location'>
      {!hideTitle && <span className='Apps_commands_title'>{t('apps.account.location.title')}</span>}
      <App_Location_Fields
        serverId={serverId}
        vmid={vmid}
        onChange={changeLocation}
        className='Apps_inline_fields'
        fieldClassName='Apps_inline_field'
        errorClassName='Apps_section_note error'
      />
      <App_Host_Fields
        key={resetCount}
        accountId={account.id}
        value={host}
        onChange={setHost}
        className='Apps_inline_fields'
        fieldClassName='Apps_inline_field'
        errorClassName='Apps_section_note error'
      />
      <p className='Apps_section_note'>{t('apps.account.location.hint')}</p>
      {host.hostAccountId && <p className='Apps_section_note'>{t('apps.account.location.coolifyHint')}</p>}
      {changed && (
        <div className='Apps_location_actions'>
          <button type='button' onClick={reset} disabled={saving}>
            {t('apps.cancel')}
          </button>
          <button type='button' className='active' onClick={() => void save()} disabled={saving}>
            {saving ? t('apps.account.location.saving') : t('apps.account.location.save')}
          </button>
        </div>
      )}
    </div>
  );
};

export default App_Location;
