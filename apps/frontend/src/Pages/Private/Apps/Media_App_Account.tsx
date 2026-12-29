import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useMediaAppStatus } from '../../../Hooks/ConnectedAccount/useMediaAppStatus';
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
import Media_App_Account_Modal from '../../../Components/Modals/Media_App_Account_Modal/Media_App_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Update_Attempts from '../../../Components/Update_Attempts/Update_Attempts';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import { MEDIA_APPS, type Media_App_Kind } from './mediaApps';

const speed = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} MB/s`;

const Media_App_Account = ({ kind }: { kind: Media_App_Kind }) => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const app = MEDIA_APPS[kind];
  const AppIcon = app.icon;
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts(kind);
  const { status, loading: checking, error, fetchStatus } = useMediaAppStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? app.name;
  const label = account?.displayName && account.displayName !== app.name ? `${app.name} · ${account.displayName}` : app.name;
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const user = app.auth === 'login' ? (account?.username ?? t('apps.media.noLogin')) : t('apps.media.apiKeyUser');
  const factValue = (value: number | undefined) => (status ? String(value ?? 0) : checking ? t('apps.loading') : '—');

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate(app.path);
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, { accountHint: t(`apps.media.credentialsHint.${app.auth}`), onReplace: () => setReplacing(true) });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo={app.path}
        backLabel={app.name}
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
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.media.notFound', { app: app.name }))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<AppIcon />}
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
              { label: t(`apps.media.kinds.${kind}.items`), value: factValue(status?.items), hint: status?.details.length ? status.details.join(' · ') : undefined },
              { label: t(`apps.media.kinds.${kind}.missing`), value: factValue(status?.missing) },
              {
                label: t(`apps.media.kinds.${kind}.queue`),
                value: kind === 'PROWLARR' || kind === 'BAZARR' ? factValue(status?.issues.length) : factValue(status?.queue),
                hint: status?.transfer ? t('apps.media.transfer', { down: speed(status.transfer.downloadSpeed), up: speed(status.transfer.uploadSpeed) }) : undefined,
              },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status && !status.issues.length && <p className='Apps_section_note'>{t('apps.media.healthy')}</p>}
            {status?.issues.map((issue, index) => (
              <p key={`${issue.source}-${index}`} className={`Apps_section_note${issue.level === 'error' ? ' error' : ''}`}>
                {[issue.source, issue.message].filter(Boolean).join(': ')}
              </p>
            ))}
            {status?.queueItems.slice(0, 8).map((item, index) => (
              <p key={`${item.title}-${index}`} className={`Apps_section_note${item.error ? ' error' : ''}`}>
                {t('apps.media.queueItem', { title: item.title, status: item.status, progress: item.progress ?? 0 })}
                {item.timeLeft ? ` · ${item.timeLeft}` : ''}
                {item.error ? ` · ${item.error}` : ''}
              </p>
            ))}
          </App_Summary>

          <App_Updates accountId={account.id} appName={app.name} />

          <Update_Attempts accountId={account.id} label={label} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<AppIcon />}
              description={t(`apps.media.accountDescription.${app.auth}`, { app: app.name })}
              type={app.name}
              name={name}
              host={account.appHost}
              user={user}
              userLabel={t('apps.media.access')}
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
                  {t(`apps.media.replace.${app.auth}`)}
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
        <Media_App_Account_Modal
          kind={kind}
          initialUrl={account?.appBaseUrl ?? ''}
          initialUsername={account?.username ?? ''}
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

export default Media_App_Account;
