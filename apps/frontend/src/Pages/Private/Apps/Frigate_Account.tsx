import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useFrigateStatus } from '../../../Hooks/ConnectedAccount/useFrigateStatus';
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
import Frigate_Account_Modal from '../../../Components/Modals/Frigate_Account_Modal/Frigate_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

const SECONDS_PER_DAY = 86_400;

const Frigate_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('FRIGATE');
  const { status, loading: checking, error, fetchStatus } = useFrigateStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? t('apps.frigate.title');
  const label = account?.displayName ? `Frigate · ${account.displayName}` : 'Frigate';
  const baseUrl = account?.appBaseUrl ?? '';
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const user = account?.username || t('apps.frigate.noLogin');

  const stopped = status ? status.cameras.filter((camera) => !camera.fps).map((camera) => camera.name) : [];
  const days = status?.uptimeSeconds ? Math.floor(status.uptimeSeconds / SECONDS_PER_DAY) : null;
  const inference = status?.detectors.find((detector) => detector.inferenceMs !== null)?.inferenceMs;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/Frigate');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t('apps.frigate.credentialsHint'), onReplace: () => setReplacing(true) });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Frigate'
        backLabel={t('apps.frigate.title')}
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
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.frigate.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Frigate />}
            state={state}
            host={account.appHost}
            user={user}
            since={account.createdAt}
            checkedAt={account.appCheckedAt ?? null}
            version={status?.version ?? account.appVersion ?? null}
            latestVersion={account.appLatestVersion}
            latestUrl={account.appLatestUrl}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.frigate.cameras'),
                value: status ? String(status.cameras.length) : checking ? t('apps.loading') : '—',
                hint: status ? (stopped.length ? t('apps.frigate.camerasStopped', { names: stopped.join(' · ') }) : t('apps.frigate.camerasOk')) : undefined,
              },
              {
                label: t('apps.frigate.detectors'),
                value: status ? status.detectors.map((detector) => detector.name).join(' · ') || '—' : '—',
                hint: inference ? t('apps.frigate.inference', { ms: Math.round(inference) }) : undefined,
              },
              {
                label: t('apps.frigate.uptime'),
                value: days === null ? '—' : days ? t('apps.frigate.uptimeValue', { count: days }) : t('apps.frigate.uptimeHours'),
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
          </App_Summary>

          <App_Updates accountId={account.id} appName={t('apps.frigate.title')} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Frigate />}
              description={t('apps.frigate.accountDescription')}
              type={t('apps.frigate.title')}
              name={name}
              host={account.appHost}
              user={user}
              userLabel={t('apps.frigate.profile')}
              version={status?.version ?? account.appVersion ?? null}
              latestVersion={account.appLatestVersion}
              latestUrl={account.appLatestUrl}
              state={state}
              since={account.createdAt}
              checkedAt={account.appCheckedAt ?? null}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.frigate.replaceLogin')}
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
        <Frigate_Account_Modal
          initialUrl={baseUrl}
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

export default Frigate_Account;
