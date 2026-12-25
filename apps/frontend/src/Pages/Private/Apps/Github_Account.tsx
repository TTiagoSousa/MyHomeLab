import './Apps.scss';
import './Github_Account.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useGithubStatus } from '../../../Hooks/ConnectedAccount/useGithubStatus';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Remove_Account from './App_Remove_Account';
import Github_Account_Modal from '../../../Components/Modals/Github_Account_Modal/Github_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';
import { dateLocale } from '../../../i18n';

const formatDate = (value: string) => new Date(value).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' });

const Github_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('GITHUB');
  const { status, loading: checking, error, fetchStatus } = useGithubStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const login = status?.login ?? account?.username ?? null;
  const name = account?.displayName ?? login ?? t('apps.github.title');
  const label = `GitHub · ${name}`;
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const rate = status?.rateLimit ?? null;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/GitHub');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t('apps.github.credentialsHint'), onReplace: () => setReplacing(true), location: false });

  const scopesText = status ? (status.scopes ? status.scopes.join(', ') || t('apps.github.noScopes') : t('apps.github.fineGrained')) : '—';

  const profile = status && (
    <div className='Github_Account_Profile'>
      {status.avatarUrl && <img src={status.avatarUrl} alt={status.login} />}
      <div>
        <strong>{status.name ?? status.login}</strong>
        <div>
          {status.htmlUrl ? (
            <a href={status.htmlUrl} target='_blank' rel='noreferrer'>
              @{status.login}
            </a>
          ) : (
            `@${status.login}`
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/GitHub'
        backLabel={t('apps.github.title')}
        title={name}
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.github.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Github />}
            state={state}
            host='github.com'
            user={login}
            since={account.createdAt}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.github.rateLimit'),
                value: rate ? t('apps.github.rateLimitValue', { remaining: rate.remaining, limit: rate.limit }) : checking ? t('apps.loading') : '—',
                hint: rate ? t('apps.github.rateLimitReset', { date: formatDate(rate.resetAt) }) : undefined,
              },
              {
                label: t('apps.github.scopes'),
                value: scopesText,
                hint: t('apps.github.scopesHint'),
              },
              {
                label: t('apps.github.tokenExpires'),
                value: status ? (status.tokenExpiresAt ? formatDate(status.tokenExpiresAt) : t('apps.github.noExpiry')) : '—',
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {profile}
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Github />}
              description={t('apps.github.accountDescription')}
              type={t('apps.github.title')}
              name={name}
              host='github.com'
              user={login}
              userLabel={t('apps.github.profile')}
              state={state}
              since={account.createdAt}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.github.replaceToken')}
                </button>
              }
            >
              {profile}
            </App_Account>
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}

      {replacing && (
        <Github_Account_Modal
          initialName={account?.displayName ?? ''}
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

export default Github_Account;
