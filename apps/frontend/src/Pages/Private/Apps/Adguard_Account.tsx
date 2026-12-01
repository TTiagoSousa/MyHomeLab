import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useAdguardStatus } from '../../../Hooks/ConnectedAccount/useAdguardStatus';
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
import Adguard_Settings from './Adguard_Settings';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

type Adguard_Panel = App_Panel | 'filters';

const Adguard_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('ADGUARD');
  const { status, loading: checking, error, fetchStatus } = useAdguardStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<Adguard_Panel | null>(null);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? account?.appHost ?? 'AdGuard';
  const label = account?.displayName ? `AdGuard · ${account.displayName}` : 'AdGuard';
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const blockedShare = status && status.queries ? ((status.blocked / status.queries) * 100).toFixed(1) : '0';
  const statsHours = status?.statsHours ?? null;
  const queriesLabel = !statsHours
    ? t('apps.adguard.queriesPeriod')
    : statsHours % 24 === 0
      ? t('apps.adguard.queriesDays', { count: statsHours / 24 })
      : t('apps.adguard.queriesHours', { count: Math.round(statsHours) });

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/AdGuard');
  };

  const closePanel = () => {
    if (panel !== 'account' && panel !== 'filters') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    accountHint: t('apps.adguard.credentialsHint'),
    extra: [
      {
        id: 'filters',
        icon: Icon.Shield,
        name: t('apps.adguard.settings.title'),
        hint: t('apps.adguard.settings.description'),
        onSelect: () => setPanel('filters'),
      },
    ],
  });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/AdGuard'
        backLabel={t('apps.adguard.title')}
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
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.adguard.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Adguard />}
            state={state}
            host={account.appHost}
            user={account.username}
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
                label: t('apps.adguard.protection'),
                value: status ? (status.protectionEnabled ? t('apps.adguard.protectionOn') : t('apps.adguard.protectionOff')) : checking ? t('apps.loading') : '—',
              },
              {
                label: queriesLabel,
                value: status ? `${blockedShare}%` : '—',
                hint: status ? t('apps.adguard.queriesValue', { queries: status.queries, blocked: status.blocked, share: blockedShare }) : undefined,
              },
              {
                label: t('apps.adguard.filters'),
                value: status ? `${status.enabledFilters}/${status.filters}` : '—',
                hint: status ? t('apps.adguard.filtersValue', { enabled: status.enabledFilters, total: status.filters, rules: status.rules }) : undefined,
              },
              {
                label: t('apps.adguard.custom'),
                value: status ? String(status.userRules) : '—',
                hint: status ? t('apps.adguard.customValue', { rules: status.userRules, allowlists: status.allowlists, rewrites: status.rewrites }) : undefined,
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
          </App_Summary>

          <App_Updates accountId={account.id} appName={t('apps.adguard.title')} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Adguard />}
              description={t('apps.adguard.accountDescription')}
              type={t('apps.adguard.title')}
              name={name}
              host={account.appHost}
              user={account.username}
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
              details={
                status && (
                  <>
                    <dt>{t('apps.adguard.protection')}</dt>
                    <dd>{status.protectionEnabled ? t('apps.adguard.protectionOn') : t('apps.adguard.protectionOff')}</dd>
                    <dt>{queriesLabel}</dt>
                    <dd>{t('apps.adguard.queriesValue', { queries: status.queries, blocked: status.blocked, share: blockedShare })}</dd>
                    <dt>{t('apps.adguard.filters')}</dt>
                    <dd>{t('apps.adguard.filtersValue', { enabled: status.enabledFilters, total: status.filters, rules: status.rules })}</dd>
                    <dt>{t('apps.adguard.custom')}</dt>
                    <dd>{t('apps.adguard.customValue', { rules: status.userRules, allowlists: status.allowlists, rewrites: status.rewrites })}</dd>
                  </>
                )
              }
              location={<App_Location account={account} onSaved={fetchConnectedAccounts} />}
            >
              <p className='Apps_section_note'>{t('apps.adguard.agentsHint')}</p>
            </App_Account>
          )}
          {panel === 'filters' &&
            (status ? (
              <Adguard_Settings key={status.filtersInterval} accountId={account.id} status={status} onChanged={() => void fetchStatus()} />
            ) : (
              <p className='Apps_section_note'>{error || t('apps.loading')}</p>
            ))}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'location' && <App_Location_Panel account={account} onSaved={fetchConnectedAccounts} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}
    </div>
  );
};

export default Adguard_Account;
