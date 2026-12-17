import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useStirlingStatus } from '../../../Hooks/ConnectedAccount/useStirlingStatus';
import { useStirlingMcp } from '../../../Hooks/ConnectedAccount/useStirlingMcp';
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
import Stirling_Account_Modal from '../../../Components/Modals/Stirling_Account_Modal/Stirling_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

const Stirling_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('STIRLING_PDF');
  const { status, loading: checking, error, fetchStatus } = useStirlingStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const { enabling, restarting, restartNeeded, error: mcpError, enableMcp } = useStirlingMcp();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? t('apps.stirling.title');
  const label = account?.displayName ? `Stirling-PDF · ${account.displayName}` : 'Stirling-PDF';
  const baseUrl = account?.appBaseUrl ?? '';
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';

  const mcpOff = Boolean(status && !status.mcpTools);
  const mcpHint = status?.mcpTools ? t('apps.stirling.mcpHint', { count: status.mcpTools }) : status?.mcpReason ? t(`apps.stirling.mcpReason.${status.mcpReason}`) : t('apps.stirling.mcpOffHint');

  const turnOnMcp = async () => {
    if (accountId && (await enableMcp(accountId))) void fetchStatus();
  };

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/StirlingPDF');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t('apps.stirling.credentialsHint'), onReplace: () => setReplacing(true) });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/StirlingPDF'
        backLabel={t('apps.stirling.title')}
        title={name}
        actions={
          account && (
            <>
              <button type='button' className='Apps_header_button compact' onClick={() => navigate(`/MyHomeLab/Apps/StirlingPDF/${accountId}/Connections`)}>
                {t('apps.stirling.connections.title')}
              </button>
              <App_Cron_Button />
              <App_Settings_Menu items={menuItems} />
            </>
          )
        }
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.stirling.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.StirlingPdf />}
            state={state}
            host={account.appHost}
            user={account.displayName}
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
                label: t('apps.stirling.tools'),
                value: status ? t('apps.stirling.operationsValue', { count: status.operations }) : checking ? t('apps.loading') : '—',
                hint: status?.disabled ? t('apps.stirling.disabledHint', { count: status.disabled }) : undefined,
              },
              {
                label: t('apps.stirling.mcp'),
                value: status ? t(status.mcpTools ? 'apps.stirling.mcpOn' : 'apps.stirling.mcpOff') : '—',
                hint: mcpHint,
              },
              {
                label: t('apps.stirling.key'),
                value: status ? t(status.isAdmin ? 'apps.stirling.keyAdmin' : 'apps.stirling.keyUser') : '—',
                hint: t('apps.stirling.keyHint'),
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status && !status.isAdmin && <p className='Apps_section_note'>{t('apps.stirling.notAdmin')}</p>}
            {mcpOff && !restarting && !restartNeeded && (
              <p className='Apps_section_note'>
                {t(status?.isAdmin ? 'apps.stirling.mcpMissing' : 'apps.stirling.mcpNeedsAdmin')}{' '}
                {status?.isAdmin && (
                  <button type='button' className='Apps_header_button compact' disabled={enabling} onClick={() => void turnOnMcp()}>
                    {enabling ? t('apps.stirling.mcpEnabling') : t('apps.stirling.mcpEnable')}
                  </button>
                )}
              </p>
            )}
            {mcpOff && restarting && <p className='Apps_section_note'>{t('apps.stirling.mcpRestarting')}</p>}
            {mcpOff && restartNeeded && <p className='Apps_section_note'>{t('apps.stirling.mcpRestartNeeded')}</p>}
            {mcpError && <p className='Apps_section_note error'>{mcpError}</p>}
          </App_Summary>

          <App_Updates accountId={account.id} appName={t('apps.stirling.title')} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.StirlingPdf />}
              description={t('apps.stirling.accountDescription')}
              type={t('apps.stirling.title')}
              name={name}
              host={account.appHost}
              user={null}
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
                  {t('apps.stirling.replaceKey')}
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
        <Stirling_Account_Modal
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

export default Stirling_Account;
