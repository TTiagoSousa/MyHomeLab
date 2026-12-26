import './Apps.scss';
import './Netbird.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useNetbirdStatus, type NetbirdStatus } from '../../../Hooks/ConnectedAccount/useNetbirdStatus';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_House from './App_House';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Remove_Account from './App_Remove_Account';
import Netbird_Account_Modal from '../../../Components/Modals/Netbird_Account_Modal/Netbird_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';
import { dateLocale } from '../../../i18n';

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '—');

const Netbird_Details = ({ status }: { status: NetbirdStatus }) => {
  const { t } = useTranslation('addons');

  return (
    <div className='Netbird_Sections'>
      <div className='Netbird_Box'>
        <span className='Netbird_Box_Title'>{t('apps.netbird.peers', { online: status.peersOnline, total: status.peers.length })}</span>
        {status.peers.length ? (
          <div className='Netbird_Table_Wrap'>
            <table className='Netbird_Table'>
              <thead>
                <tr>
                  <th>{t('apps.netbird.peer')}</th>
                  <th>{t('apps.netbird.ip')}</th>
                  <th>{t('apps.netbird.os')}</th>
                  <th>{t('apps.netbird.version')}</th>
                  <th>{t('apps.netbird.lastSeen')}</th>
                  <th>{t('apps.netbird.groups')}</th>
                </tr>
              </thead>
              <tbody>
                {status.peers.map((peer) => (
                  <tr key={peer.id}>
                    <td>
                      <span className={`Netbird_Dot ${peer.connected ? 'on' : 'off'}`} aria-label={peer.connected ? t('apps.netbird.online') : t('apps.netbird.offline')} />
                      <span className='Netbird_Peer_Name'>{peer.name}</span>
                      {peer.loginExpired && <span className='Apps_chip'>{t('apps.netbird.loginExpired')}</span>}
                      {peer.approvalRequired && <span className='Apps_chip'>{t('apps.netbird.approvalRequired')}</span>}
                    </td>
                    <td>{peer.ip}</td>
                    <td>{peer.os ?? '—'}</td>
                    <td>{peer.version ?? '—'}</td>
                    <td>{peer.connected ? t('apps.netbird.now') : formatDate(peer.lastSeen)}</td>
                    <td>{peer.groups.join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className='Apps_section_note'>{t('apps.netbird.noPeers')}</p>
        )}
      </div>

      <div className='Netbird_Boxes'>
        <div className='Netbird_Box'>
          <span className='Netbird_Box_Title'>{t('apps.netbird.policies')}</span>
          {status.policies.length ? (
            <ul className='Netbird_List'>
              {status.policies.map((policy) => (
                <li key={policy.id}>
                  <span>
                    <span className={`Netbird_Dot ${policy.enabled ? 'on' : 'off'}`} />
                    {policy.name}
                  </span>
                  <span className='Netbird_Soft'>{policy.enabled ? t('apps.netbird.rules', { count: policy.rules }) : t('apps.netbird.disabled')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='Apps_section_note'>{t('apps.netbird.none')}</p>
          )}
        </div>

        <div className='Netbird_Box'>
          <span className='Netbird_Box_Title'>{t('apps.netbird.groupsTitle')}</span>
          {status.groups.length ? (
            <ul className='Netbird_List'>
              {status.groups.map((group) => (
                <li key={group.id}>
                  <span>{group.name}</span>
                  <span className='Netbird_Soft'>{t('apps.netbird.groupPeers', { count: group.peers })}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='Apps_section_note'>{t('apps.netbird.none')}</p>
          )}
        </div>

        <div className='Netbird_Box'>
          <span className='Netbird_Box_Title'>{t('apps.netbird.routes')}</span>
          {status.routes.length || status.networks.length ? (
            <ul className='Netbird_List'>
              {status.networks.map((network) => (
                <li key={network.id}>
                  <span>{network.name}</span>
                  <span className='Netbird_Soft'>{t('apps.netbird.networkResources', { count: network.resources })}</span>
                </li>
              ))}
              {status.routes.map((route) => (
                <li key={route.id}>
                  <span>
                    <span className={`Netbird_Dot ${route.enabled ? 'on' : 'off'}`} />
                    {route.networkId} · {route.target}
                  </span>
                  <span className='Netbird_Soft'>{route.via || '—'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='Apps_section_note'>{t('apps.netbird.none')}</p>
          )}
        </div>

        <div className='Netbird_Box'>
          <span className='Netbird_Box_Title'>{t('apps.netbird.settings')}</span>
          <dl className='Apps_details'>
            <dt>{t('apps.netbird.loginExpiration')}</dt>
            <dd>{status.account.peerLoginExpirationEnabled ? t('apps.netbird.hours', { count: status.account.peerLoginExpirationHours ?? 0 }) : t('apps.netbird.disabled')}</dd>
            <dt>{t('apps.netbird.peerApproval')}</dt>
            <dd>{status.account.peerApprovalEnabled === null ? '—' : status.account.peerApprovalEnabled ? t('apps.netbird.enabled') : t('apps.netbird.disabled')}</dd>
            <dt>{t('apps.netbird.dnsDomain')}</dt>
            <dd>{status.account.dnsDomain ?? '—'}</dd>
            <dt>{t('apps.netbird.networkRange')}</dt>
            <dd>{status.account.networkRange ?? '—'}</dd>
            <dt>{t('apps.netbird.dns')}</dt>
            <dd>{status.nameserverGroups}</dd>
            <dt>{t('apps.netbird.setupKeys')}</dt>
            <dd>{status.setupKeys}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
};

const Netbird_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('NETBIRD');
  const { status, loading: checking, error, fetchStatus } = useNetbirdStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const name = account?.displayName ?? t('apps.netbird.title');
  const label = `NetBird · ${name}`;
  const state = !account?.isActive ? 'off' : error ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const offline = status ? status.peers.length - status.peersOnline : 0;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/Netbird');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    accountHint: t('apps.netbird.credentialsHint'),
    onReplace: () => setReplacing(true),
    replaceHint: t('apps.netbird.replaceHint'),
    location: false,
  });

  return (
    <div className='Apps Netbird'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Netbird'
        backLabel={t('apps.netbird.title')}
        title={name}
        helpTopic='netbird'
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.netbird.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Netbird />}
            state={state}
            host={account.appHost}
            user={status?.user?.name ?? account.username ?? null}
            since={account.createdAt}
            checkedAt={status?.checkedAt ?? null}
            version={null}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              { label: t('apps.netbird.peersOnline'), value: status ? `${status.peersOnline}/${status.peers.length}` : '—' },
              { label: t('apps.netbird.peersOffline'), value: status ? String(offline) : '—' },
              { label: t('apps.netbird.policies'), value: status ? String(status.policies.filter((policy) => policy.enabled).length) : '—' },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status && <Netbird_Details status={status} />}
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Netbird />}
              description={t('apps.netbird.accountDescription')}
              type={t('apps.netbird.kind')}
              name={name}
              host={account.appHost}
              user={status?.user?.name ?? account.username ?? null}
              version={null}
              state={state}
              since={account.createdAt}
              checkedAt={status?.checkedAt ?? null}
              checking={checking}
              onCheck={() => void fetchStatus()}
              removing={removing}
              onDisconnect={disconnect}
              location={<App_House account={account} onSaved={fetchConnectedAccounts} />}
              actions={
                <button type='button' onClick={() => setReplacing(true)}>
                  {t('apps.netbird.replaceToken')}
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
        <Netbird_Account_Modal
          initialName={account.displayName ?? ''}
          initialUrl={account.appBaseUrl ?? ''}
          initialHouseId={account.houseId ?? ''}
          initialRoomId={account.roomId ?? ''}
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

export default Netbird_Account;
