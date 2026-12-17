import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useHomeAssistantStatus } from '../../../Hooks/ConnectedAccount/useHomeAssistantStatus';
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
import Home_Assistant_Account_Modal from '../../../Components/Modals/Home_Assistant_Account_Modal/Home_Assistant_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

const Home_Assistant_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('HOME_ASSISTANT');
  const { status, loading: checking, error, fetchStatus } = useHomeAssistantStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? account?.appHost ?? 'Home Assistant';
  const label = account?.displayName ? `Home Assistant · ${account.displayName}` : 'Home Assistant';
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/HomeAssistant');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t('apps.homeAssistant.credentialsHint'), onReplace: () => setReplacing(true) });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/HomeAssistant'
        backLabel={t('apps.homeAssistant.title')}
        title={name}
        actions={
          account && (
            <>
              <button type='button' className='Apps_header_button compact' onClick={() => navigate(`/MyHomeLab/Apps/HomeAssistant/${accountId}/Connections`)}>
                {t('apps.homeAssistant.connections.title')}
              </button>
              <App_Cron_Button />
              <App_Settings_Menu items={menuItems} />
            </>
          )
        }
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.homeAssistant.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.HomeAssistant />}
            state={state}
            host={account.appHost}
            user={status?.user ?? account.username}
            since={account.createdAt}
            checkedAt={account.appCheckedAt ?? null}
            version={status?.version ?? account.appVersion ?? null}
            latestVersion={status?.latestVersion ?? account.appLatestVersion}
            latestUrl={status?.latestUrl ?? account.appLatestUrl}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.homeAssistant.entities'),
                value: status ? String(status.entities) : checking ? t('apps.loading') : '—',
                hint: status ? t('apps.homeAssistant.entitiesValue', { entities: status.entities, devices: status.devices, areas: status.areas }) : undefined,
              },
              {
                label: t('apps.homeAssistant.configs'),
                value: status ? String(status.automations + status.scripts + status.scenes) : '—',
                hint: status
                  ? t('apps.homeAssistant.configsValue', { automations: status.automations, scripts: status.scripts, scenes: status.scenes })
                  : undefined,
              },
              {
                label: t('apps.homeAssistant.pendingUpdates'),
                value: status ? String(status.pendingUpdates) : '—',
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
          </App_Summary>

          <App_Updates accountId={account.id} appName={t('apps.homeAssistant.title')} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.HomeAssistant />}
              description={t('apps.homeAssistant.accountDescription')}
              type={t('apps.homeAssistant.title')}
              name={name}
              host={account.appHost}
              user={status?.user ?? account.username}
              version={status?.version ?? account.appVersion ?? null}
              latestVersion={status?.latestVersion ?? account.appLatestVersion}
              latestUrl={status?.latestUrl ?? account.appLatestUrl}
              state={state}
              since={account.createdAt}
              checkedAt={account.appCheckedAt ?? null}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.homeAssistant.replaceToken')}
                </button>
              }
              details={
                status && (
                  <>
                    <dt>{t('apps.homeAssistant.entities')}</dt>
                    <dd>{t('apps.homeAssistant.entitiesValue', { entities: status.entities, devices: status.devices, areas: status.areas })}</dd>
                    <dt>{t('apps.homeAssistant.configs')}</dt>
                    <dd>{t('apps.homeAssistant.configsValue', { automations: status.automations, scripts: status.scripts, scenes: status.scenes })}</dd>
                    <dt>{t('apps.homeAssistant.pendingUpdates')}</dt>
                    <dd>{status.pendingUpdates}</dd>
                  </>
                )
              }
              location={<App_Location account={account} onSaved={fetchConnectedAccounts} />}
            >
              <p className='Apps_section_note'>{t('apps.homeAssistant.agentsHint')}</p>
            </App_Account>
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'location' && <App_Location_Panel account={account} onSaved={fetchConnectedAccounts} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}

      {replacing && (
        <Home_Assistant_Account_Modal
          initialUrl={account?.appBaseUrl ?? ''}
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

export default Home_Assistant_Account;
