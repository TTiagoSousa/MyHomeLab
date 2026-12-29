import {
  ConnectedAccount,
  ConnectionProvider,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { createForgejoClient } from 'src/forgejo/forgejo.client';
import {
  AppRelease,
  cleanVersion,
  compareVersions,
  latestCodebergRelease,
  latestGithubRelease,
  ReleaseNote,
  ReleaseRepository,
} from 'src/integrations/releases';
import { fetchTrekAppConfig, TREK_REPOSITORY } from 'src/trek/trek.client';
import { OPENGYM_REPOSITORY, openGymVersion } from 'src/opengym/opengym.client';
import {
  GAMETRACKER_REPOSITORY,
  gameTrackerVersion,
} from 'src/gametracker/gametracker.client';
import { IMMICH_REPOSITORY, immichVersion } from 'src/immich/immich.client';
import {
  STIRLING_REPOSITORY,
  stirlingVersion,
} from 'src/stirling/stirling.client';
import {
  PAPERLESS_REPOSITORY,
  paperlessVersion,
} from 'src/paperless/paperless.client';
import {
  createHomeAssistantClient,
  HOME_ASSISTANT_REPOSITORY,
} from 'src/home-assistant/home-assistant.client';
import {
  ADGUARD_REPOSITORY,
  createAdguardClient,
} from 'src/adguard/adguard.client';
import {
  NEXTCLOUD_REPOSITORY,
  nextcloudForAccount,
} from 'src/nextcloud/nextcloud.client';
import { PLANE_REPOSITORY, planeVersion } from 'src/plane/plane.client';
import {
  GITEA_MIRROR_REPOSITORY,
  giteaMirrorVersion,
} from 'src/gitea-mirror/gitea-mirror.client';
import {
  JELLYFIN_REPOSITORY,
  jellyfinVersion,
} from 'src/jellyfin/jellyfin.client';
import {
  latestQbittorrentRelease,
  MEDIA_APPS,
  MediaAppKind,
  mediaAppVersion,
} from 'src/media-stack/media-stack.client';
import {
  DISPATCHARR_REPOSITORY,
  dispatcharrVersion,
} from 'src/dispatcharr/dispatcharr.client';
import { COOLIFY_REPOSITORY, coolifyVersion } from 'src/coolify/coolify.client';
import {
  NGINX_PROXY_MANAGER_REPOSITORY,
  nginxProxyManagerVersion,
} from 'src/nginx-proxy-manager/nginx-proxy-manager.client';
import {
  CLICKHOUSE_REPOSITORY,
  clickhouseVersion,
  latestClickhouseRelease,
} from 'src/clickhouse/clickhouse.client';
import {
  VAULTWARDEN_REPOSITORY,
  vaultwardenVersion,
} from 'src/vaultwarden/vaultwarden.client';
import {
  SOLIDTIME_REPOSITORY,
  solidtimeVersion,
} from 'src/solidtime/solidtime.client';
import { postgresVersion } from 'src/postgres/postgres.client';
import {
  latestPbsRelease,
  PBS_RELEASE_NOTES_URL,
  pbsVersion,
} from 'src/pbs/pbs.client';
import { FRIGATE_REPOSITORY, frigateVersion } from 'src/frigate/frigate.client';
import {
  latestPostgresRelease,
  POSTGRES_ISSUES_NOTE,
  postgresReleaseHistory,
} from 'src/postgres/postgres.releases';
import { NotificationService } from 'src/notification/notification.service';
import { isVersionString } from 'src/integrations/app-fetch';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';

interface VersionSource {
  appName: string;
  /**
   * Onde estão as notas e as issues (o estudo das atualizações lê-as daqui). Uma app sem
   * releases num repositório (o PostgreSQL) não o tem e dá as notas em releaseHistory.
   */
  repository?: ReleaseRepository;
  installed: (account: ConnectedAccount) => Promise<string>;
  /** A versão mais recente; recebe a instalada (o PostgreSQL só oferece minors da mesma major). */
  latest: (installed: string) => Promise<AppRelease | null>;
  /** As notas entre a instalada (exclusive) e a nova, quando não vêm das releases do repositório. */
  releaseHistory?: (from: string, to: string) => Promise<ReleaseNote[]>;
  /** O que o estudo lê no lugar das issues, quando a app não as tem num repositório. */
  issuesNote?: string;
}

/** As apps ligadas que dizem a versão que têm, e onde se vê a mais recente. */
export const VERSION_SOURCES: Partial<
  Record<ConnectionProvider, VersionSource>
> = {
  [ConnectionProvider.FORGEJO]: {
    appName: 'Forgejo',
    repository: { host: 'codeberg', repo: 'forgejo/forgejo' },
    installed: (account) =>
      createForgejoClient({
        baseUrl: account.baseUrl ?? '',
        token: account.accessToken ?? '',
      }).version(),
    latest: () => latestCodebergRelease('forgejo/forgejo'),
  },
  [ConnectionProvider.TREK]: {
    appName: 'TREK',
    repository: { host: 'github', repo: TREK_REPOSITORY },
    installed: async (account) =>
      (await fetchTrekAppConfig(account.baseUrl ?? '')).version ?? '',
    latest: () => latestGithubRelease(TREK_REPOSITORY),
  },
  [ConnectionProvider.OPENGYM]: {
    appName: 'openGym',
    repository: { host: 'github', repo: OPENGYM_REPOSITORY },
    installed: (account) => openGymVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(OPENGYM_REPOSITORY),
  },
  [ConnectionProvider.GAMETRACKER]: {
    appName: 'GamesTracker',
    repository: { host: 'github', repo: GAMETRACKER_REPOSITORY },
    installed: (account) => gameTrackerVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(GAMETRACKER_REPOSITORY),
  },
  [ConnectionProvider.IMMICH]: {
    appName: 'Immich',
    repository: { host: 'github', repo: IMMICH_REPOSITORY },
    installed: (account) => immichVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(IMMICH_REPOSITORY),
  },
  [ConnectionProvider.PAPERLESS]: {
    appName: 'Paperless-ngx',
    repository: { host: 'github', repo: PAPERLESS_REPOSITORY },
    installed: (account) =>
      paperlessVersion(account.baseUrl ?? '', account.accessToken ?? ''),
    latest: () => latestGithubRelease(PAPERLESS_REPOSITORY),
  },
  [ConnectionProvider.STIRLING_PDF]: {
    appName: 'Stirling-PDF',
    repository: { host: 'github', repo: STIRLING_REPOSITORY },
    installed: (account) =>
      stirlingVersion(account.baseUrl ?? '', account.accessToken ?? ''),
    latest: () => latestGithubRelease(STIRLING_REPOSITORY),
  },
  [ConnectionProvider.PLANE]: {
    appName: 'Plane',
    repository: { host: 'github', repo: PLANE_REPOSITORY },
    installed: (account) => planeVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(PLANE_REPOSITORY),
  },
  [ConnectionProvider.GITEA_MIRROR]: {
    appName: 'Gitea Mirror',
    repository: { host: 'github', repo: GITEA_MIRROR_REPOSITORY },
    installed: (account) => giteaMirrorVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(GITEA_MIRROR_REPOSITORY),
  },
  [ConnectionProvider.JELLYFIN]: {
    appName: 'Jellyfin',
    repository: { host: 'github', repo: JELLYFIN_REPOSITORY },
    installed: (account) => jellyfinVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(JELLYFIN_REPOSITORY),
  },
  ...Object.fromEntries(
    (Object.keys(MEDIA_APPS) as MediaAppKind[]).map((kind) => [
      kind,
      {
        appName: MEDIA_APPS[kind].name,
        repository: { host: 'github', repo: MEDIA_APPS[kind].repository },
        installed: (account: ConnectedAccount) =>
          mediaAppVersion(kind, account.baseUrl ?? '', {
            apiKey: account.accessToken,
            username: account.username,
            password: account.appPassword,
          }),
        latest: () =>
          kind === 'QBITTORRENT'
            ? latestQbittorrentRelease()
            : latestGithubRelease(MEDIA_APPS[kind].repository),
      } satisfies VersionSource,
    ]),
  ),
  [ConnectionProvider.DISPATCHARR]: {
    appName: 'Dispatcharr',
    repository: { host: 'github', repo: DISPATCHARR_REPOSITORY },
    installed: (account) => dispatcharrVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(DISPATCHARR_REPOSITORY),
  },
  [ConnectionProvider.COOLIFY]: {
    appName: 'Coolify',
    repository: { host: 'github', repo: COOLIFY_REPOSITORY },
    installed: (account) =>
      coolifyVersion(account.baseUrl ?? '', account.accessToken ?? ''),
    latest: () => latestGithubRelease(COOLIFY_REPOSITORY),
  },
  [ConnectionProvider.NGINX_PROXY_MANAGER]: {
    appName: 'Nginx Proxy Manager',
    repository: { host: 'github', repo: NGINX_PROXY_MANAGER_REPOSITORY },
    installed: (account) => nginxProxyManagerVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(NGINX_PROXY_MANAGER_REPOSITORY),
  },
  [ConnectionProvider.CLICKHOUSE]: {
    appName: 'ClickHouse',
    repository: { host: 'github', repo: CLICKHOUSE_REPOSITORY },
    installed: (account) =>
      clickhouseVersion(
        account.baseUrl ?? '',
        account.username ?? '',
        account.accessToken ?? '',
      ),
    latest: (installed) => latestClickhouseRelease(installed),
  },
  [ConnectionProvider.SOLIDTIME]: {
    appName: 'solidtime',
    repository: { host: 'github', repo: SOLIDTIME_REPOSITORY },
    // A API não diz a versão: lê-se nos contentores, no CT onde corre (ver solidtimeVersion).
    installed: (account) => solidtimeVersion(account),
    latest: () => latestGithubRelease(SOLIDTIME_REPOSITORY),
  },
  [ConnectionProvider.PBS]: {
    appName: 'Proxmox Backup Server',
    // Sem releases num repositório: a versão nova vem do apt público da Proxmox.
    installed: (account) =>
      pbsVersion({
        baseUrl: account.baseUrl ?? '',
        tokenId: account.username ?? '',
        tokenSecret: account.accessToken ?? '',
        fingerprint: account.tlsFingerprint,
      }),
    latest: (installed) => latestPbsRelease(installed),
    issuesNote: `O PBS não tem issues públicas num repositório: as notas de cada versão estão em ${PBS_RELEASE_NOTES_URL} e os problemas conhecidos no fórum da Proxmox (forum.proxmox.com).`,
  },
  [ConnectionProvider.FRIGATE]: {
    appName: 'Frigate',
    repository: { host: 'github', repo: FRIGATE_REPOSITORY },
    installed: (account) =>
      frigateVersion({
        baseUrl: account.baseUrl ?? '',
        username: account.username,
        password: account.accessToken,
      }),
    latest: () => latestGithubRelease(FRIGATE_REPOSITORY),
  },
  [ConnectionProvider.POSTGRES]: {
    appName: 'PostgreSQL',
    installed: (account) =>
      postgresVersion({
        baseUrl: account.baseUrl ?? '',
        user: account.username ?? '',
        password: account.accessToken ?? '',
      }),
    latest: (installed) => latestPostgresRelease(installed),
    releaseHistory: (from, to) => postgresReleaseHistory(from, to),
    issuesNote: POSTGRES_ISSUES_NOTE,
  },
  [ConnectionProvider.VAULTWARDEN]: {
    appName: 'Vaultwarden',
    repository: { host: 'github', repo: VAULTWARDEN_REPOSITORY },
    installed: (account) => vaultwardenVersion(account.baseUrl ?? ''),
    latest: () => latestGithubRelease(VAULTWARDEN_REPOSITORY),
  },
  [ConnectionProvider.HOME_ASSISTANT]: {
    appName: 'Home Assistant',
    repository: { host: 'github', repo: HOME_ASSISTANT_REPOSITORY },
    installed: async (account) =>
      (
        await createHomeAssistantClient(
          account.baseUrl ?? '',
          account.accessToken ?? '',
        ).config()
      ).version,
    latest: () => latestGithubRelease(HOME_ASSISTANT_REPOSITORY),
  },
  [ConnectionProvider.ADGUARD]: {
    appName: 'AdGuard',
    repository: { host: 'github', repo: ADGUARD_REPOSITORY },
    installed: async (account) =>
      (
        await createAdguardClient(
          account.baseUrl ?? '',
          account.username ?? '',
          account.appPassword ?? '',
        ).status()
      ).version,
    latest: () => latestGithubRelease(ADGUARD_REPOSITORY),
  },
  [ConnectionProvider.NEXTCLOUD]: {
    appName: 'Nextcloud',
    repository: { host: 'github', repo: NEXTCLOUD_REPOSITORY },
    installed: async (account) =>
      (await nextcloudForAccount(account).status()).version,
    latest: () => latestGithubRelease(NEXTCLOUD_REPOSITORY),
  },
};

const updateSubject = (account: ConnectedAccount) => `update:${account.id}`;

// As páginas de estado esperam pela verificação, mas só até aqui: sem Internet ou com o
// limite do GitHub esgotado ficavam 15 s à espera. Passado isto, responde-se com a versão
// guardada e a verificação acaba em segundo plano (e grava o que encontrar).
const PAGE_WAIT_MS = 4_000;

/**
 * Vê a versão instalada de uma app ligada e a mais recente publicada; guarda as
 * duas e abre (ou mexe n')a atualização (AppUpdate). Se a app ou as releases não
 * responderem, não mexe em nada — não se sabe se já há versão nova. Com `waitMs`
 * finito, devolve a conta como estava se a verificação demorar mais do que isso.
 */
export async function checkAppVersion(
  account: ConnectedAccount,
  repository: PrismaConnectedAccountRepository,
  notifications: NotificationService,
  updates?: { onVersionChecked(account: ConnectedAccount): Promise<void> },
  waitMs = PAGE_WAIT_MS,
): Promise<ConnectedAccount> {
  const check = runVersionCheck(account, repository, notifications, updates);
  if (!Number.isFinite(waitMs)) return check;
  check.catch(() => undefined);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<ConnectedAccount>((resolve) => {
    timer = setTimeout(() => resolve(account), waitMs);
  });
  try {
    return await Promise.race([check, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function runVersionCheck(
  account: ConnectedAccount,
  repository: PrismaConnectedAccountRepository,
  notifications: NotificationService,
  updates?: { onVersionChecked(account: ConnectedAccount): Promise<void> },
): Promise<ConnectedAccount> {
  const source = VERSION_SOURCES[account.provider];
  if (!source || !account.baseUrl) return account;

  const installed = await source
    .installed(account)
    .then(cleanVersion, () => null);
  // Uma página de login (SSO) ou de proxy no lugar da versão abria uma "atualização" de
  // lixo e punha um agente a estudá-la: só se guarda o que parece mesmo uma versão.
  if (!isVersionString(installed)) return account;
  const latest = await source.latest(installed).catch(() => null);
  if (!latest || !isVersionString(latest.version)) return account;

  const updateAvailable = compareVersions(latest.version, installed) > 0;
  const updated = await repository.update(account.id, {
    appVersion: installed,
    appLatestVersion: updateAvailable ? latest.version : null,
    appLatestUrl: updateAvailable ? latest.url : null,
    appCheckedAt: new Date(),
  });

  // A versão nova já não abre aviso: vira a atualização e a tarefa do quadro, e é lá
  // que o agente pergunta. Fecha-se só o aviso "tem atualização" de antes.
  await notifications.resolveUserSubject(
    account.userId,
    updateSubject(account),
    NotificationKind.APP_UPDATE,
  );
  // A versão nova vira (ou mexe n')a atualização e na tarefa do quadro.
  await updates?.onVersionChecked(updated).catch(() => undefined);
  return updated;
}
