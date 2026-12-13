import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { usePbsStatus } from '../../../Hooks/ConnectedAccount/usePbsStatus';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_Location from './App_Location';
import App_Summary from './App_Summary';
import App_Updates from './App_Updates';
import App_Settings_Menu from './App_Settings_Menu';
import App_Cron_Button from './App_Cron_Button';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Location_Panel from './App_Location_Panel';
import App_Remove_Account from './App_Remove_Account';
import Pbs_Account_Modal from '../../../Components/Modals/Pbs_Account_Modal/Pbs_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import { formatBytes, formatPercent, formatUptime } from '../Servers/format';
import * as Icon from '../../../Imports/icons';

const Pbs_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('PBS');
  const { status, loading: checking, error, fetchStatus } = usePbsStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? t('apps.pbs.title');
  const label = account?.displayName ? `PBS · ${account.displayName}` : 'PBS';
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const tokenId = status?.tokenId ?? account?.username ?? null;
  const used = status?.datastores.reduce((sum, item) => sum + (item.used ?? 0), 0) ?? 0;
  const total = status?.datastores.reduce((sum, item) => sum + (item.total ?? 0), 0) ?? 0;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/PBS');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t('apps.pbs.credentialsHint'), onReplace: () => setReplacing(true) });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/PBS'
        backLabel={t('apps.pbs.title')}
        title={name}
        actions={
          account && (
            <>
              <App_Cron_Button />
              <App_Settings_Menu items={menuItems} />
            </>
          )
        }
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.pbs.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Pbs />}
            state={state}
            host={account.appHost}
            user={tokenId}
            since={account.createdAt}
            checkedAt={status?.checkedAt ?? account.appCheckedAt ?? null}
            version={status?.version ?? account.appVersion ?? null}
            latestVersion={account.appLatestVersion}
            latestUrl={account.appLatestUrl}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.pbs.datastores'),
                value: status ? String(status.datastores.length) : checking ? t('apps.loading') : '—',
                hint: status && total ? t('apps.pbs.datastoresHint', { used: formatBytes(used), total: formatBytes(total) }) : undefined,
              },
              {
                label: t('apps.pbs.uptime'),
                value: status?.node ? formatUptime(status.node.uptime) : '—',
                hint: status && !status.node ? t('apps.pbs.nodeHidden') : undefined,
              },
              {
                label: t('apps.pbs.memory'),
                value: status?.node?.memory ? formatPercent(status.node.memory.used / status.node.memory.total) : '—',
                hint: status?.node?.memory ? t('apps.pbs.memoryHint', { used: formatBytes(status.node.memory.used), total: formatBytes(status.node.memory.total) }) : undefined,
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status?.datastores.length ? (
              <ul className='Apps_section_note'>
                {status.datastores.map((item) => (
                  <li key={item.name}>
                    {item.error
                      ? t('apps.pbs.datastoreError', { name: item.name, error: item.error })
                      : t('apps.pbs.datastoreItem', {
                          name: item.name,
                          used: formatBytes(item.used),
                          total: formatBytes(item.total),
                          percent: item.used != null && item.total ? formatPercent(item.used / item.total) : '—',
                        })}
                  </li>
                ))}
              </ul>
            ) : null}
          </App_Summary>

          <App_Updates accountId={account.id} appName={t('apps.pbs.title')} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Pbs />}
              description={t('apps.pbs.accountDescription')}
              type={t('apps.pbs.title')}
              name={name}
              host={account.appHost}
              user={tokenId}
              userLabel={t('apps.pbs.token')}
              version={status?.version ?? account.appVersion ?? null}
              latestVersion={account.appLatestVersion}
              latestUrl={account.appLatestUrl}
              state={state}
              since={account.createdAt}
              checkedAt={status?.checkedAt ?? account.appCheckedAt ?? null}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              details={
                <p className='Apps_section_note'>
                  {account.tlsFingerprint ? t('apps.pbs.fingerprintPinned', { fingerprint: account.tlsFingerprint }) : t('apps.pbs.fingerprintNone')}
                </p>
              }
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.pbs.replaceToken')}
                </button>
              }
              location={<App_Location account={account} onSaved={fetchConnectedAccounts} />}
            />
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'location' && <App_Location_Panel account={account} onSaved={fetchConnectedAccounts} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}

      {replacing && (
        <Pbs_Account_Modal
          initialUrl={account?.appBaseUrl ?? ''}
          initialTokenId={account?.username ?? ''}
          initialFingerprint={account?.tlsFingerprint ?? ''}
          onClose={() => setReplacing(false)}
          onSaved={() => {
            setReplacing(false);
            fetchConnectedAccounts();
            void fetchStatus();
          }}
        />
      )}
    </div>
  );
};

export default Pbs_Account;
