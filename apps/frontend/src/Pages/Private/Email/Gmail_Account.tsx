import '../Apps/Apps.scss';
import './Gmail_Account.scss';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useEmailRules } from '../../../Hooks/EmailRule/useEmailRules';
import { useEmailRule, type RunScope } from '../../../Hooks/EmailRule/useEmailRule';
import { useGmailStats } from '../../../Hooks/ConnectedAccount/useGmailStats';
import { Apps_Detail_Header, Apps_Section } from '../Apps/appsShared';
import App_Account from '../Apps/App_Account';
import App_Settings_Menu from '../Apps/App_Settings_Menu';
import App_Cron_Button from '../Apps/App_Cron_Button';
import { appSettingsLink } from '../Apps/appSettingsItems';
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
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const { emailRules } = useEmailRules(accountId ?? '');
  const { runEmailRules, loading: running } = useEmailRule(accountId ?? '');
  const { gmailStats, loading: statsLoading, fetchGmailStats } = useGmailStats(accountId ?? null);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.emailAddress ?? t('account.fallbackTitle');

  const run = async (scope: RunScope) => {
    await runEmailRules(scope);
    await fetchGmailStats();
    fetchConnectedAccounts();
  };

  const [removeOpen, setRemoveOpen] = useState(false);

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/Gmail');
  };

  const stats = [
    { key: 'inbox', value: gmailStats?.inboxTotal, tone: 'attention' },
    { key: 'read', value: gmailStats?.inboxRead, tone: 'positive' },
    { key: 'all', value: gmailStats?.mailboxTotal, tone: 'neutral' },
  ];

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Gmail'
        backLabel={t('page.title')}
        title={name}
        actions={
          account && (
            <div className='Apps_header_actions'>
              <App_Cron_Button to={`/MyHomeLab/Apps/Gmail/${account.id}/Cron`} />
              <App_Settings_Menu
                items={[
                  appSettingsLink('rules', t, () => navigate(`/MyHomeLab/Apps/Gmail/Rules?account=${account.id}`)),
                  {
                    id: 'remove',
                    icon: Icon.Logout,
                    name: t('addons:apps.appSettings.items.remove.name'),
                    hint: t('addons:apps.appSettings.items.remove.hint'),
                    danger: true,
                    onSelect: () => setRemoveOpen(true),
                  },
                ]}
              />
            </div>
          )
        }
      />

      {!account ? (
        <p className='Apps_intro'>{loading ? t('account.loading') : t('account.notFound')}</p>
      ) : (
        <div className='Apps_list'>
          <App_Account
            icon={<Icon.Mail />}
            description={t('page.organizerDescription')}
            type={t('addons:apps.gmail.title')}
            name={name}
            user={account.emailAddress}
            state={account.isActive ? 'ok' : 'off'}
            since={account.createdAt}
            checkedAt={account.lastRunAt}
            removing={removing}
            onDisconnect={disconnect}
          >
            <div className='Gmail_stats'>
              {stats.map((stat) => (
                <div key={stat.key} className={`Gmail_stat ${stat.tone}`}>
                  <span className='Gmail_stat_value'>{formatStat(stat.value)}</span>
                  <span className='Gmail_stat_label'>{t(`account.stats.${stat.key}`)}</span>
                </div>
              ))}
              <button
                type='button'
                className={`Gmail_stat_refresh${statsLoading ? ' loading' : ''}`}
                disabled={statsLoading}
                onClick={() => void fetchGmailStats({ notifyOnError: true })}
                title={t('account.stats.refresh')}
                aria-label={t('account.stats.refresh')}
              >
                <Icon.Refresh />
              </button>
            </div>
          </App_Account>

          <Apps_Section
            id='app-rules'
            icon={<Icon.Doc />}
            title={t('account.sections.rules')}
            description={t('account.meta', {
              rules: t('account.rules', { count: emailRules.length }),
              lastRun: formatRelativeTime(account.lastRunAt, t),
            })}
          >
            <p className='Apps_intro'>{t('account.rulesCron')}</p>

            <div className='Apps_footer'>
              <button type='button' disabled={running} onClick={() => run('INBOX')}>
                {t('run.inbox')}
              </button>
              <button type='button' disabled={running} onClick={() => run('ALL')}>
                {t('run.all')}
              </button>
              <button type='button' onClick={() => navigate(`/MyHomeLab/Apps/Gmail/${account.id}/Cron`)}>
                {t('account.openCron')}
              </button>
              <button type='button' className='active' onClick={() => navigate(`/MyHomeLab/Apps/Gmail/Rules?account=${account.id}`)}>
                {t('account.viewRules')}
              </button>
            </div>
          </Apps_Section>

          <div id='app-agents'>
            <Agent_Access type='APP' targetId={account.id} label={`Gmail · ${name}`} />
          </div>
          <div id='app-docs'>
            <Linked_Docs type='APP' targetId={account.id} label={`Gmail · ${name}`} />
          </div>
          <div id='app-schedules'>
            <Linked_Schedules type='APP' targetId={account.id} label={`Gmail · ${name}`} />
          </div>
        </div>
      )}
      {account && removeOpen && (
        <App_Modal onClose={() => setRemoveOpen(false)}>
          <App_Remove_Account name={name} onCancel={() => setRemoveOpen(false)} onConfirm={disconnect} />
        </App_Modal>
      )}
    </div>
  );
};

export default Gmail_Account;
