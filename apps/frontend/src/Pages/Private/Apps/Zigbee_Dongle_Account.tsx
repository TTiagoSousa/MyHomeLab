import './Apps.scss';
import './Zigbee_Dongle.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useZigbeeDongleStatus, type ZigbeeDongleDetails } from '../../../Hooks/ConnectedAccount/useZigbeeDongleStatus';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_House from './App_House';
import App_Summary from './App_Summary';
import App_Settings_Menu from './App_Settings_Menu';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import App_Remove_Account from './App_Remove_Account';
import { formatUptime } from './tplinkRouterFormat';
import Zigbee_Dongle_Account_Modal from '../../../Components/Modals/Zigbee_Dongle_Account_Modal/Zigbee_Dongle_Account_Modal';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';
import { dateLocale } from '../../../i18n';

const formatDate = (value: string) => new Date(value).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' });

const Zigbee_Dongle_Details = ({ dongle }: { dongle: ZigbeeDongleDetails }) => {
  const { t } = useTranslation('addons');

  const versionText = (current: string | null, latest: string | null) => {
    if (!current) return '—';
    if (!latest) return current;
    return latest === current ? t('apps.zigbeeDongle.upToDate', { version: current }) : t('apps.zigbeeDongle.newVersion', { version: current, latest });
  };

  return (
    <div className='Zigbee_Dongle_Boxes'>
      <div className='Zigbee_Dongle_Box'>
        <span className='Zigbee_Dongle_Box_Title'>{t('apps.zigbeeDongle.zigbee')}</span>
        <dl className='Apps_details'>
          <dt>{t('apps.zigbeeDongle.mode')}</dt>
          <dd>{dongle.mg24Mode ?? '—'}</dd>
          <dt>{t('apps.zigbeeDongle.mg24Firmware')}</dt>
          <dd>{versionText(dongle.mg24Firmware, dongle.mg24Latest)}</dd>
          <dt>{t('apps.zigbeeDongle.sdk')}</dt>
          <dd>{dongle.mg24Sdk ?? '—'}</dd>
          <dt>{t('apps.zigbeeDongle.baudrate')}</dt>
          <dd>{dongle.baudrate ?? '—'}</dd>
          <dt>{t('apps.zigbeeDongle.ieee')}</dt>
          <dd>{dongle.ieee ?? '—'}</dd>
        </dl>
      </div>

      <div className='Zigbee_Dongle_Box'>
        <span className='Zigbee_Dongle_Box_Title'>{t('apps.zigbeeDongle.device')}</span>
        <dl className='Apps_details'>
          <dt>{t('apps.zigbeeDongle.model')}</dt>
          <dd>{dongle.model}</dd>
          <dt>{t('apps.zigbeeDongle.esp32Firmware')}</dt>
          <dd>{versionText(dongle.esp32Version, dongle.esp32Latest)}</dd>
          <dt>{t('apps.zigbeeDongle.uptime')}</dt>
          <dd>{formatUptime(dongle.uptime, t)}</dd>
          <dt>{t('apps.zigbeeDongle.network')}</dt>
          <dd>{dongle.network ?? '—'}</dd>
          <dt>{t('apps.zigbeeDongle.ip')}</dt>
          <dd>{dongle.ip ?? '—'}</dd>
          <dt>{t('apps.zigbeeDongle.mac')}</dt>
          <dd>{dongle.mac ?? '—'}</dd>
        </dl>
      </div>

      <div className='Zigbee_Dongle_Box'>
        <span className='Zigbee_Dongle_Box_Title'>{t('apps.zigbeeDongle.notifications')}</span>
        {dongle.notifications.length ? (
          <ul className='Zigbee_Dongle_Notifications'>
            {dongle.notifications.map((item, index) => (
              <li key={`${item.at ?? ''}-${index}`}>
                <span>{item.text}</span>
                {item.at && <time dateTime={item.at}>{formatDate(item.at)}</time>}
              </li>
            ))}
          </ul>
        ) : (
          <p className='Apps_section_note'>{t('apps.zigbeeDongle.noNotifications')}</p>
        )}
      </div>
    </div>
  );
};

const Zigbee_Dongle_Account = () => {
  const { t } = useTranslation('addons');
  const { accountId } = useParams();
  const navigate = useNavigate();
  const { connectedAccounts, loading, error: accountsError, fetchConnectedAccounts } = useConnectedAccounts('ZIGBEE_DONGLE');
  const { status, loading: checking, error, fetchStatus } = useZigbeeDongleStatus(accountId);
  const { deleteConnectedAccount, loading: removing } = useConnectedAccount();
  const [panel, setPanel] = useState<App_Panel | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const account = connectedAccounts.find((item) => item.id === accountId);
  const dongle = status?.dongle ?? null;
  const name = account?.displayName ?? dongle?.name ?? t('apps.zigbeeDongle.title');
  const label = `SONOFF Dongle · ${name}`;
  const state = !account?.isActive ? 'off' : error || (status && !status.online) ? 'error' : checking && !status ? 'checking' : status ? 'ok' : 'unknown';
  const stateLabel = status?.online && !status.loggedIn ? t('apps.zigbeeDongle.reachableOnly') : undefined;

  const disconnect = async () => {
    if (account && (await deleteConnectedAccount(account.id))) navigate('/MyHomeLab/Apps/ZigbeeDongle');
  };

  const closePanel = () => {
    if (panel !== 'account') setLinkedVersion(linkedVersion + 1);
    setPanel(null);
  };

  const menuItems = appSettingsItems(t, setPanel, {
    accountHint: t('apps.zigbeeDongle.credentialsHint'),
    onReplace: () => setReplacing(true),
    replaceHint: t('apps.zigbeeDongle.replaceHint'),
    location: false,
  });

  const haValue = !dongle || dongle.haConnected === null ? '—' : dongle.haConnected ? t('apps.zigbeeDongle.haConnected') : t('apps.zigbeeDongle.haDisconnected');
  const haHint = dongle?.haConnected && dongle.connectedFor !== null ? t('apps.zigbeeDongle.connectedFor', { duration: formatUptime(dongle.connectedFor, t) }) : t('apps.zigbeeDongle.haHint');

  return (
    <div className='Apps Zigbee_Dongle'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/ZigbeeDongle'
        backLabel={t('apps.zigbeeDongle.title')}
        title={name}
        helpTopic='zigbeeDongle'
        actions={account && <App_Settings_Menu items={menuItems} />}
      />

      {!account ? (
        <p className='Apps_intro'>{accountsError || (loading ? t('apps.loading') : t('apps.zigbeeDongle.notFound'))}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.ZigbeeDongle />}
            state={state}
            stateLabel={stateLabel}
            host={account.appHost}
            user={account.username ?? null}
            since={account.createdAt}
            checkedAt={status?.checkedAt ?? null}
            version={status?.version ?? account.appVersion ?? null}
            checking={checking}
            onCheck={() => void fetchStatus()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              { label: t('apps.zigbeeDongle.ha'), value: haValue, hint: haHint },
              { label: t('apps.zigbeeDongle.mode'), value: dongle?.mg24Mode ?? '—' },
              { label: t('apps.zigbeeDongle.uptime'), value: formatUptime(dongle?.uptime ?? null, t) },
            ]}
          >
            {error && <p className='Apps_section_note error'>{error}</p>}
            {status?.error && <p className='Apps_section_note error'>{status.error}</p>}
            {status && !status.loggedIn && !status.passwordSaved && <p className='Apps_section_note'>{t('apps.zigbeeDongle.noPasswordNote')}</p>}
            {dongle && <Zigbee_Dongle_Details dongle={dongle} />}
          </App_Summary>

          <App_Linked_Cards key={linkedVersion} type='APP' targetId={account.id} onOpen={setPanel} />
        </div>
      )}

      {account && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.ZigbeeDongle />}
              description={t('apps.zigbeeDongle.accountDescription')}
              type={t('apps.zigbeeDongle.kind')}
              name={name}
              host={account.appHost}
              user={account.username ?? null}
              version={status?.version ?? account.appVersion ?? null}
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
                  {t('apps.zigbeeDongle.replacePassword')}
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
        <Zigbee_Dongle_Account_Modal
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

export default Zigbee_Dongle_Account;
