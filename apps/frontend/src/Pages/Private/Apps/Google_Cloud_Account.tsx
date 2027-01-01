import './Apps.scss';
import './Google_Cloud.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useGoogleCloudStatus, type GoogleCloudServer, type GoogleCloudSettings, type GoogleCloudStatus } from '../../../Hooks/ConnectedAccount/useGoogleCloudStatus';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Remove_Account from './App_Remove_Account';
import Google_Cloud_Account_Modal from '../../../Components/Modals/Google_Cloud_Account_Modal/Google_Cloud_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';
import Google_Cloud_Access from './Google_Cloud_Access';

interface Google_Cloud_Servers_Props {
  status: GoogleCloudStatus;
  saving: boolean;
  onSave: (settings: GoogleCloudSettings) => Promise<boolean>;
}

const Google_Cloud_Servers = ({ status, saving, onSave }: Google_Cloud_Servers_Props) => {
  const { t } = useTranslation('addons');
  const saved = status.servers.filter((server) => server.enabled).map((server) => server.key);
  const [chosen, setChosen] = useState<string[]>(saved);
  const changed = chosen.length !== saved.length || chosen.some((key) => !saved.includes(key));

  const toggle = (key: string, on: boolean) => setChosen(on ? [...chosen, key] : chosen.filter((item) => item !== key));

  const stateOf = (server: GoogleCloudServer) => {
    if (!server.enabled) return t('apps.googleCloud.serverOff');
    if (server.error) return t('apps.googleCloud.serverError');
    return t('apps.googleCloud.serverTools', { count: server.tools ?? 0, reads: server.readTools ?? 0 });
  };

  return (
    <div className='Google_Cloud_Box'>
      <div className='Google_Cloud_Box_Head'>
        <span className='Google_Cloud_Box_Title'>{t('apps.googleCloud.servers')}</span>
        <button type='button' className='Google_Cloud_Save' onClick={() => void onSave({ servers: chosen })} disabled={saving || !changed}>
          {t('apps.googleCloud.saveServers')}
        </button>
      </div>
      <p className='Apps_section_note'>{t('apps.googleCloud.serversHint')}</p>
      <ul className='Google_Cloud_Servers'>
        {status.servers.map((server) => (
          <li key={server.key}>
            <label className='Google_Cloud_Server'>
              <input type='checkbox' checked={chosen.includes(server.key)} onChange={(e) => toggle(server.key, e.target.checked)} />
              <span className={`Google_Cloud_Dot ${!server.enabled ? 'off' : server.error ? 'error' : 'on'}`} />
              <span className='Google_Cloud_Server_Name'>{server.name}</span>
              <span className='Google_Cloud_Soft'>{stateOf(server)}</span>
            </label>
            {server.enabled && server.error && (
              <p className='Google_Cloud_Error'>
                {server.error}
                <span>{t('apps.googleCloud.serverFix', { service: server.service })}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

const Google_Cloud_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('GOOGLE_CLOUD');
  const { status, loading: checking, error, fetchStatus, saveSettings } = useGoogleCloudStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? t('apps.googleCloud.title');
  const label = `Google Cloud · ${name}`;
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const enabled = status?.servers.filter((server) => server.enabled) ?? [];
  const answering = enabled.filter((server) => !server.error);

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/GoogleCloud');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    accountHint: t('apps.googleCloud.credentialsHint'),
    onReplace: () => setReplacing(true),
    replaceHint: t('apps.googleCloud.replaceHint'),
    location: false,
  });

  return (
    <div className='Apps Google_Cloud'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/GoogleCloud'
        backLabel={t('apps.googleCloud.title')}
        title={name}
        helpTopic='googleCloud'
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.googleCloud.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.GoogleCloud />}
            state={state}
            host={status?.project.projectId ?? account.username}
            user={status?.serviceAccount ?? account.emailAddress ?? null}
            since={account.createdAt}
            checkedAt={status?.checkedAt ?? null}
            version={null}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              { label: t('apps.googleCloud.scope'), value: status ? t(`googleCloudModal.scopes.${status.scope}`) : '—' },
              { label: t('apps.googleCloud.project'), value: status?.project.displayName ?? status?.project.projectId ?? account.username ?? '—' },
              { label: t('apps.googleCloud.projectsCount'), value: status?.projects ? String(status.projects.length) : '—' },
              { label: t('googleCloudModal.allowDelete'), value: status ? t(status.allowDelete ? 'apps.googleCloud.yes' : 'apps.googleCloud.no') : '—' },
              { label: t('apps.googleCloud.serversOn'), value: status ? String(enabled.length) : '—' },
              { label: t('apps.googleCloud.serversAnswering'), value: status ? `${answering.length}/${enabled.length}` : '—' },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status?.project.error && <p className='Apps_section_note'>{t('apps.googleCloud.projectError', { error: status.project.error })}</p>}
            {status && <Google_Cloud_Access key={`access-${status.checkedAt}`} status={status} saving={checking} onSave={saveSettings} />}
            {status && <Google_Cloud_Servers key={status.checkedAt} status={status} saving={checking} onSave={saveSettings} />}
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.GoogleCloud />}
              description={t('apps.googleCloud.accountDescription')}
              type={t('apps.googleCloud.kind')}
              name={name}
              host={account.username}
              user={account.emailAddress ?? null}
              userLabel={t('apps.googleCloud.serviceAccount')}
              version={null}
              state={state}
              since={account.createdAt}
              checkedAt={status?.checkedAt ?? null}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.googleCloud.replaceKey')}
                </button>
              }
            />
          )}
          {panel === 'agents' && <Agent_Access type='APP' targetId={account.id} label={label} />}
          {panel === 'docs' && <Linked_Docs type='APP' targetId={account.id} label={label} />}
          {panel === 'schedules' && <Linked_Schedules type='APP' targetId={account.id} label={label} />}
          {panel === 'remove' && <App_Remove_Account name={name} removing={removing} onCancel={closePanel} onConfirm={disconnect} />}
        </App_Modal>
      )}

      {replacing && account && (
        <Google_Cloud_Account_Modal
          initialName={account.displayName ?? ''}
          initialProject={account.username ?? ''}
          initialScope={status?.scope}
          initialAllowDelete={status?.allowDelete}
          lockScope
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

export default Google_Cloud_Account;
