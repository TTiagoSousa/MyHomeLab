import './Apps.scss';
import './Google_Drive.scss';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useAppMcp } from '../../../Hooks/ConnectedAccount/useAppMcp';
import { useDriveLinks } from '../../../Hooks/GoogleDrive/useDriveLinks';
import { useAlert } from '../../../Contexts/Alert_Context';
import App_Connections from './App_Connections';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Modal from './App_Modal';
import App_Remove_Account from './App_Remove_Account';
import Google_Drive_Links from './Google_Drive_Links';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

const LIST_PATH = '/MyHomeLab/Apps/GoogleDrive';

const Google_Drive_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading } = useConnectedAccounts('GOOGLE_DRIVE');
  const { deleteConnectedAccount, connectGoogleDriveAccount, loading: removing } = useConnectedAccount();
  const { mcp, checking: checkingMcp, removing: removingMcp, connectMcp, checkMcp, removeMcp } = useAppMcp(accountId);
  const { links } = useDriveLinks();
  const { setAlert } = useAlert();
  const [searchParams, setSearchParams] = useSearchParams();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [linkedVersion, setLinkedVersion] = useState(0);

  useEffect(() => {
    const result = searchParams.get('mcp');
    if (!result) return;
    setAlert({
      open: true,
      message: t(`apps.connections.results.${result}`, { defaultValue: t('apps.connections.results.failed') }),
      type: result === 'ok' ? 'success' : 'error',
    });
    setPanel('account');
    searchParams.delete('mcp');
    setSearchParams(searchParams, { replace: true });
  }, []);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.emailAddress ?? t('apps.googleDrive.title');
  const label = `Google Drive · ${name}`;
  const state = account?.isActive ? 'ok' : 'off';
  const accountLinks = links.filter((link) => link.accountId === accountId);
  const mcpState = !mcp?.connected ? 'off' : mcp.lastError ? 'error' : 'on';
  const driveUrl = `https://drive.google.com/drive/my-drive${account?.emailAddress ? `?authuser=${encodeURIComponent(account.emailAddress)}` : ''}`;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate(LIST_PATH);
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    location: false,
    onReplace: connectGoogleDriveAccount,
    replaceHint: t('google.reconnect'),
  });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo={LIST_PATH}
        backLabel={t('apps.googleDrive.title')}
        title={name}
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{loading ? t('apps.googleDrive.account.loading') : t('apps.googleDrive.account.notFound')}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.GoogleDrive />}
            state={state}
            host='drive.google.com'
            user={account.emailAddress}
            since={account.createdAt}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.googleDrive.account.linked'),
                value: String(accountLinks.length),
                hint: t('apps.googleDrive.account.linkedHint'),
              },
              {
                label: t('apps.connections.mcp'),
                value: t(`apps.connections.states.${mcpState}`),
                hint: mcp?.connected && mcp.toolCount !== null ? t('apps.connections.tools', { count: mcp.toolCount }) : undefined,
              },
              {
                label: t('apps.googleDrive.account.access'),
                value: t('apps.googleDrive.account.accessValue'),
                hint: t('apps.googleDrive.meta'),
              },
            ]}
          >
            {!account.isActive && <p className='Apps_section_note error'>{t('google.reconnectChip')}</p>}
            <div className='Apps_footer'>
              <button type='button' onClick={() => setPanel('account')}>
                {t('apps.connections.title')}
              </button>
              <button type='button' className='active' onClick={() => window.open(driveUrl, '_blank', 'noopener')}>
                {t('apps.googleDrive.account.open')}
              </button>
            </div>
          </App_Summary>

          <Google_Drive_Links accounts={[account]} accountId={account.id} />

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.GoogleDrive />}
              description={t('apps.googleDrive.description')}
              type={t('apps.googleDrive.title')}
              name={name}
              user={account.emailAddress}
              state={state}
              since={account.createdAt}
              removing={removing}
              onDisconnect={disconnect}
              actions={
                <button type='button' onClick={connectGoogleDriveAccount}>
                  {t('google.reconnect')}
                </button>
              }
            >
              <App_Connections
                apiConnected={account.isActive}
                apiHint={t('apps.connections.driveApiHint')}
                mcpAvailable
                mcp={mcp}
                mcpHint={t('apps.connections.driveMcpHint')}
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

export default Google_Drive_Account;
