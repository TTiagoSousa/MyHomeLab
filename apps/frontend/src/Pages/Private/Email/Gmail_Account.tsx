import '../Apps/Apps.scss';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useEmailRules } from '../../../Hooks/EmailRule/useEmailRules';
import { useEmailRule, type RunScope } from '../../../Hooks/EmailRule/useEmailRule';
import { useGmailStats } from '../../../Hooks/ConnectedAccount/useGmailStats';
import { useAppMcp } from '../../../Hooks/ConnectedAccount/useAppMcp';
import { useAlert } from '../../../Contexts/Alert_Context';
import App_Connections from '../Apps/App_Connections';
import { Apps_Detail_Header } from '../Apps/appsShared';
import App_Account from '../Apps/App_Account';
import App_Summary from '../Apps/App_Summary';
import App_Settings_Menu from '../Apps/App_Settings_Menu';
import App_Cron_Button from '../Apps/App_Cron_Button';
import App_Linked_Cards from '../Apps/App_Linked_Cards';
import { appSettingsItems, appSettingsLink, type App_Panel } from '../Apps/appSettingsItems';
import App_Modal from '../Apps/App_Modal';
import App_Remove_Account from '../Apps/App_Remove_Account';
import { formatRelativeTime } from '../Apps/relativeTime';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';
import { dateLocale } from '../../../i18n';

const formatStat = (value: number | undefined) => (value === undefined ? '—' : value.toLocaleString(dateLocale()));

const Gmail_Account = () => {
  const { t } = useTranslation('email');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, fetchConnectedAccounts } = useConnectedAccounts('GMAIL');
  const { deleteConnectedAccount, connectGoogleAccount, loading: removing } = useConnectedAccount();
  const { emailRules } = useEmailRules(accountId ?? '');
  const { runEmailRules, loading: running } = useEmailRule(accountId ?? '');
  const { gmailStats, loading: statsLoading, fetchGmailStats } = useGmailStats(accountId ?? null);
  const { mcp, checking: checkingMcp, removing: removingMcp, connectMcp, checkMcp, removeMcp } = useAppMcp(accountId);
  const { setAlert } = useAlert();
  const [searchParams, setSearchParams] = useSearchParams();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [linkedVersion, setLinkedVersion] = useState(0);

  useEffect(() => {
    const result = searchParams.get('mcp');
    if (!result) return;
    setAlert({
      open: true,
      message: t(`addons:apps.connections.results.${result}`, { defaultValue: t('addons:apps.connections.results.failed') }),
      type: result === 'ok' ? 'success' : 'error',
    });
    setPanel('account');
    searchParams.delete('mcp');
    setSearchParams(searchParams, { replace: true });
  }, []);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.emailAddress ?? t('account.fallbackTitle');
  const label = `Gmail · ${name}`;
  const state = account?.isActive ? 'ok' : 'off';
  const rulesPath = `/MyHomeLab/Apps/Gmail/Rules?account=${accountId}`;

  const run = async (scope: RunScope) => {
    await runEmailRules(scope);
    await fetchGmailStats();
    fetchConnectedAccounts();
  };

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/Gmail');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    location: false,
    onReplace: connectGoogleAccount,
    replaceHint: t('addons:google.reconnect'),
    extra: [appSettingsLink('rules', t, () => navigate(rulesPath))],
  });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Gmail'
        backLabel={t('page.title')}
        title={name}
        actions={
          account && (
            <>
              <App_Cron_Button to={`/MyHomeLab/Apps/Gmail/${account.id}/Cron`} />
              <App_Settings_Menu items={menuItems} />
            </>
          )
        }
      />

      {!account ? (
        <p className='Apps_intro'>{loading ? t('account.loading') : t('account.notFound')}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Mail />}
            state={state}
            host={account.emailAddress}
            user={account.emailAddress}
            since={account.createdAt}
            checkedAt={account.lastRunAt}
            checking={statsLoading}
            onCheck={() => void fetchGmailStats({ notifyOnError: true })}
            onOpenAccount={() => setPanel('account')}
            facts={[
              { label: t('account.stats.inbox'), value: formatStat(gmailStats?.inboxTotal) },
              { label: t('account.stats.read'), value: formatStat(gmailStats?.inboxRead) },
              { label: t('account.stats.all'), value: formatStat(gmailStats?.mailboxTotal) },
              {
                label: t('account.sections.rules'),
                value: String(emailRules.length),
                hint: t('account.meta', {
                  rules: t('account.rules', { count: emailRules.length }),
                  lastRun: formatRelativeTime(account.lastRunAt, t),
                }),
              },
            ]}
          >
            {!account.isActive && <p className='Apps_section_note error'>{t('addons:google.reconnectChip')}</p>}
            <div className='Apps_footer'>
              <button type='button' disabled={running} onClick={() => run('INBOX')}>
                {t('run.inbox')}
              </button>
              <button type='button' disabled={running} onClick={() => run('ALL')}>
                {t('run.all')}
              </button>
              <button type='button' className='active' onClick={() => navigate(rulesPath)}>
                {t('account.viewRules')}
              </button>
            </div>
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Mail />}
              description={t('page.organizerDescription')}
              type={t('addons:apps.gmail.title')}
              name={name}
              user={account.emailAddress}
              state={state}
              since={account.createdAt}
              checkedAt={account.lastRunAt}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={connectGoogleAccount}>
                  {t('addons:google.reconnect')}
                </button>
              }
            >
              <App_Connections
                apiConnected={account.isActive}
                apiHint={t('addons:apps.connections.gmailApiHint')}
                mcpAvailable
                mcp={mcp}
                mcpHint={t('addons:apps.connections.gmailMcpHint')}
                checking={checkingMcp}
                removing={removingMcp}
                onConnect={connectMcp}
                onCheck={() => void checkMcp()}
                onRemove={removeMcp}
              />
            </App_Account>
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}
    </div>
  );
};

export default Gmail_Account;
