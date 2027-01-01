import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useServers } from '../../../Hooks/Servers/useServers';
import App_Row from './App_Row';
import Apps_Filters, { type Hosting_Filter, type Connection_Filter, type Kind_Filter } from './Apps_Filters';
import Custom_App_Account_Modal from '../../../Components/Modals/Custom_App_Account_Modal/Custom_App_Account_Modal';
import Apps_Mcp from './Apps_Mcp';
import { APP_KINDS, type App_Kind } from './appsCatalog';
import * as Icon from '../../../Imports/icons';
import Page_Help from '../../../Components/Page_Help/Page_Help';

const CATALOG: { kind: App_Kind; descriptionKey: string }[] = [
  { kind: 'NEXTCLOUD', descriptionKey: 'apps.nextcloud.description' },
  { kind: 'GMAIL', descriptionKey: 'apps.gmail.description' },
  { kind: 'GOOGLE_TASKS', descriptionKey: 'apps.googleTasks.description' },
  { kind: 'GOOGLE_CALENDAR', descriptionKey: 'apps.googleCalendar.description' },
  { kind: 'GOOGLE_DRIVE', descriptionKey: 'apps.googleDrive.description' },
  { kind: 'FORGEJO', descriptionKey: 'apps.forgejo.description' },
  { kind: 'TREK', descriptionKey: 'apps.trek.description' },
  { kind: 'HOME_ASSISTANT', descriptionKey: 'apps.homeAssistant.description' },
  { kind: 'ADGUARD', descriptionKey: 'apps.adguard.description' },
  { kind: 'OPENGYM', descriptionKey: 'apps.openGym.description' },
  { kind: 'GAMETRACKER', descriptionKey: 'apps.gameTracker.description' },
  { kind: 'IMMICH', descriptionKey: 'apps.immich.description' },
  { kind: 'PAPERLESS', descriptionKey: 'apps.paperless.description' },
  { kind: 'SOLIDTIME', descriptionKey: 'apps.solidtime.description' },
  { kind: 'STIRLING_PDF', descriptionKey: 'apps.stirling.description' },
  { kind: 'PLANE', descriptionKey: 'apps.plane.description' },
  { kind: 'GITEA_MIRROR', descriptionKey: 'apps.giteaMirror.description' },
  { kind: 'GITHUB', descriptionKey: 'apps.github.description' },
  { kind: 'INFISICAL', descriptionKey: 'apps.infisical.description' },
  { kind: 'VAULTWARDEN', descriptionKey: 'apps.vaultwarden.description' },
  { kind: 'POSTGRES', descriptionKey: 'apps.postgres.description' },
  { kind: 'CLICKHOUSE', descriptionKey: 'apps.clickhouse.description' },
  { kind: 'NGINX_PROXY_MANAGER', descriptionKey: 'apps.nginxProxyManager.description' },
  { kind: 'TPLINK_ROUTER', descriptionKey: 'apps.tplinkRouter.description' },
  { kind: 'ZIGBEE_DONGLE', descriptionKey: 'apps.zigbeeDongle.description' },
  { kind: 'NETBIRD', descriptionKey: 'apps.netbird.description' },
  { kind: 'GOOGLE_CLOUD', descriptionKey: 'apps.googleCloud.description' },
  { kind: 'COOLIFY', descriptionKey: 'apps.coolify.description' },
  { kind: 'PBS', descriptionKey: 'apps.pbs.description' },
  { kind: 'FRIGATE', descriptionKey: 'apps.frigate.description' },
  { kind: 'DISPATCHARR', descriptionKey: 'apps.dispatcharr.description' },
  { kind: 'JELLYFIN', descriptionKey: 'apps.jellyfin.description' },
  { kind: 'RADARR', descriptionKey: 'apps.media.kinds.RADARR.description' },
  { kind: 'SONARR', descriptionKey: 'apps.media.kinds.SONARR.description' },
  { kind: 'PROWLARR', descriptionKey: 'apps.media.kinds.PROWLARR.description' },
  { kind: 'BAZARR', descriptionKey: 'apps.media.kinds.BAZARR.description' },
  { kind: 'QBITTORRENT', descriptionKey: 'apps.media.kinds.QBITTORRENT.description' },
  { kind: 'PROXMOX', descriptionKey: 'apps.proxmox.description' },
];

const Apps = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts();
  const { servers } = useServers();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'mcp' ? 'mcp' : 'apps';
  const [search, setSearch] = useState('');
  const [hosting, setHosting] = useState<Hosting_Filter>('');
  const [connection, setConnection] = useState<Connection_Filter>('');
  const [kind, setKind] = useState<Kind_Filter>('');
  const [addingCustom, setAddingCustom] = useState(false);

  const countOf = (appKind: App_Kind) =>
    appKind === 'PROXMOX' ? servers.length : connectedAccounts.filter((account) => account.provider === appKind).length;

  const statusOf = (appKind: App_Kind) => {
    const count = countOf(appKind);
    if (!count) return t('apps.notConnected');
    return appKind === 'PROXMOX' ? t('apps.proxmox.servers', { count }) : t('apps.accounts', { count });
  };

  const words = search.trim().toLowerCase();
  const visible = CATALOG.filter((item) => {
    if (kind === 'custom') return false;
    const appHosting = APP_KINDS[item.kind].hosting;
    if (hosting && appHosting !== hosting && !(appHosting === 'both' && hosting !== 'both')) return false;
    if (connection === 'connected' && !countOf(item.kind)) return false;
    if (connection === 'notConnected' && countOf(item.kind)) return false;
    if (!words) return true;
    return `${t(APP_KINDS[item.kind].titleKey)} ${t(item.descriptionKey)}`.toLowerCase().includes(words);
  });

  const hostNameOf = (hostAccountId: string | null | undefined) => connectedAccounts.find((account) => account.id === hostAccountId)?.displayName ?? null;
  const customApps = connectedAccounts
    .filter((account) => account.provider === 'CUSTOM_APP')
    .filter((account) => {
      if (kind === 'integrated' || hosting === 'cloud' || connection === 'notConnected') return false;
      if (!words) return true;
      return `${account.displayName ?? ''} ${account.appBaseUrl ?? ''}`.toLowerCase().includes(words);
    });

  const customDescription = (account: (typeof customApps)[number]) => {
    const hostName = hostNameOf(account.hostAccountId);
    const address = account.appHost ?? account.appBaseUrl ?? '';
    return hostName ? `${address} · ${t('apps.customApp.runsIn', { name: hostName })}` : address;
  };

  const rows = [
    ...visible.map((item) => {
      const KindIcon = APP_KINDS[item.kind].icon;
      return {
        key: item.kind,
        name: t(APP_KINDS[item.kind].titleKey),
        props: {
          icon: <KindIcon />,
          name: t(APP_KINDS[item.kind].titleKey),
          description: t(item.descriptionKey),
          hosting: t(`page.filters.hosting.${APP_KINDS[item.kind].hosting}`),
          status: statusOf(item.kind),
          connected: countOf(item.kind) > 0,
          onOpen: () => navigate(APP_KINDS[item.kind].listPath ?? '/MyHomeLab/Apps'),
        },
      };
    }),
    ...customApps.map((account) => {
      const name = account.displayName || t('apps.customApp.title');
      return {
        key: account.id,
        name,
        props: {
          icon: <Icon.World />,
          name,
          description: customDescription(account),
          hosting: t('page.filters.kind.customOne'),
          status: account.isActive ? t('apps.customApp.active') : t('apps.customApp.paused'),
          connected: account.isActive,
          onOpen: () => navigate(`/MyHomeLab/Apps/Custom/${account.id}`),
        },
      };
    }),
  ].sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));

  return (
    <div className='Apps'>
      <header>
        <div className='Right_Side'>
          <span>{t('page.title')}</span>
          <Page_Help topic='apps' />
        </div>
      </header>

      <p className='Apps_intro'>{t('page.description')}</p>

      <div className='Apps_list'>
        <div className='Apps_tabs' role='tablist'>
          {(['apps', 'mcp'] as const).map((item) => (
            <button key={item} type='button' role='tab' aria-selected={view === item} className={view === item ? 'active' : ''} onClick={() => setParams(item === 'apps' ? {} : { view: item }, { replace: true })}>
              {t(`page.tabs.${item}`)}
            </button>
          ))}
        </div>

        {view === 'mcp' && <Apps_Mcp search={search} onSearch={setSearch} />}

        {view === 'apps' && <Apps_Filters search={search} hosting={hosting} connection={connection} kind={kind} onSearch={setSearch} onHosting={setHosting} onConnection={setConnection} onKind={setKind} />}

        {view === 'apps' && (
          <section className='Apps_section Apps_apps'>
            <header className='Apps_catalog_head'>
              <div className='Apps_section_title'>
                <Icon.Plus />
                <div>
                  <span>{t('page.catalog.title')}</span>
                  <p>{t('page.catalog.description')}</p>
                </div>
              </div>
            </header>
            {rows.map((row) => (
              <App_Row key={row.key} {...row.props} />
            ))}
            {visible.length === 0 && customApps.length === 0 && <p className='Apps_section_note'>{t('page.filters.noResults')}</p>}
          </section>
        )}

        {view === 'apps' && (
          <section className='Apps_section'>
            <header>
              <div className='Apps_section_title'>
                <Icon.World />
                <div>
                  <span>{t('apps.customApp.title')}</span>
                  <p>{t('apps.customApp.description')}</p>
                </div>
              </div>
              <button type='button' className='Apps_custom_add' onClick={() => setAddingCustom(true)}>
                <Icon.Plus />
                <span>{t('apps.customApp.add')}</span>
              </button>
            </header>
          </section>
        )}
      </div>

      {addingCustom && (
        <Custom_App_Account_Modal
          onClose={() => setAddingCustom(false)}
          onSaved={() => {
            setAddingCustom(false);
            fetchConnectedAccounts();
          }}
        />
      )}
    </div>
  );
};

export default Apps;
