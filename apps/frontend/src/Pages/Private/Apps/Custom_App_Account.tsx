import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useServiceMonitors, type MonitorStatus } from '../../../Hooks/ServiceMonitors/useServiceMonitors';
import { useServers } from '../../../Hooks/Servers/useServers';
import { Apps_Detail_Header } from './appsShared';
import App_Account, { type App_Account_State } from './App_Account';
import App_Location from './App_Location';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Modal from './App_Modal';
import App_Linked_Cards, { type App_Linked_Panel } from './App_Linked_Cards';
import { appSettingsItems } from './appSettingsItems';
import Custom_App_Edit from './Custom_App_Edit';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

type Custom_App_Panel = 'account' | App_Linked_Panel;

const PANEL_SECTIONS: Record<string, Custom_App_Panel> = {
  account: 'account',
  location: 'account',
  agents: 'agents',
  docs: 'docs',
  schedules: 'schedules',
};

const MONITOR_STATE: Record<MonitorStatus, App_Account_State> = {
  UP: 'ok',
  DOWN: 'error',
  UNKNOWN: 'unknown',
};

const Custom_App_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('CUSTOM_APP');
  const { monitors, checkingId, checkMonitor, fetchMonitors } = useServiceMonitors();
  const { servers } = useServers();
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<Custom_App_Panel | null>(null);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const monitor = monitors.find((item) => item.app?.id === accountId);
  const name = account?.displayName ?? t('apps.customApp.title');
  const label = account?.displayName ?? t('apps.customApp.title');
  const checking = !!monitor && checkingId === monitor.id;
  const state: App_Account_State = !account?.isActive ? 'off' : checking ? 'checking' : monitor ? MONITOR_STATE[monitor.status] : 'unknown';
  const serverName = monitor?.server?.name ?? servers.find((server) => server.id === account?.serverConnectionId)?.name ?? null;
  const guestLabel = account?.guestVmid != null ? (monitor?.guestName ? `${account.guestVmid} · ${monitor.guestName}` : String(account.guestVmid)) : null;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/Custom');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(['account', 'location', 'agents', 'docs', 'schedules'], t, t('apps.customApp.accountHint')).map((item) =>
    PANEL_SECTIONS[item.id] ? { ...item, onSelect: () => setPanel(PANEL_SECTIONS[item.id]) } : item,
  );

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Custom'
        backLabel={t('apps.customApp.title')}
        title={name}
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.customApp.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.World />}
            state={state}
            stateLabel={monitor && !checking ? t(`apps.customApp.monitor.states.${monitor.status}`) : undefined}
            stateHint={monitor?.lastError ?? (monitor ? undefined : t('apps.customApp.monitor.pending'))}
            host={account.appBaseUrl}
            user={account.displayName}
            since={account.createdAt}
            checkedAt={monitor?.lastCheckedAt ?? null}
            checking={checking}
            onCheck={monitor ? () => void checkMonitor(monitor.id) : undefined}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.customApp.server'),
                value: serverName ?? '—',
                hint: account.serverConnectionId ? undefined : t('apps.customApp.noServerHint'),
              },
              {
                label: t('apps.customApp.guest'),
                value: guestLabel ?? '—',
              },
              {
                label: t('apps.customApp.monitor.latency'),
                value: monitor?.lastLatencyMs != null ? t('apps.customApp.monitor.latencyValue', { ms: monitor.lastLatencyMs }) : '—',
                hint: t('apps.customApp.monitor.intervalHint', { minutes: monitor?.intervalMinutes ?? 5 }),
              },
            ]}
          >
            {monitor?.status === 'DOWN' && monitor.lastError && <p className='Apps_section_note error'>{monitor.lastError}</p>}
            {!account.serverConnectionId && <p className='Apps_section_note'>{t('apps.customApp.noServerHint')}</p>}
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <>
            <Custom_App_Edit
              account={account}
              onSaved={() => {
                fetchConnectedAccounts();
                fetchMonitors();
              }}
            />
            <App_Account
              icon={<Icon.World />}
              description={t('apps.customApp.accountDescription')}
              type={t('apps.customApp.title')}
              name={name}
              host={account.appBaseUrl}
              state={state}
              since={account.createdAt}
              checkedAt={monitor?.lastCheckedAt ?? null}
              checking={checking}
              onCheck={monitor ? () => void checkMonitor(monitor.id) : undefined}
              removing={removing}
              onDisconnect={disconnect}
              location={
                <App_Location
                  account={account}
                  onSaved={() => {
                    fetchConnectedAccounts();
                    fetchMonitors();
                  }}
                />
              }
            />
            </>
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
        </App_Modal>
      )}
    </div>
  );
};

export default Custom_App_Account;
