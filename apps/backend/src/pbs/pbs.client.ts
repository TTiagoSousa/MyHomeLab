import { Agent } from 'https';
import { connect } from 'tls';
import { isIP } from 'net';
import { X509Certificate } from 'crypto';
import { gunzipSync } from 'zlib';
import axios, { AxiosError } from 'axios';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { describeFetchError, looksLikeHtml } from 'src/integrations/app-fetch';

// O Proxmox Backup Server: a API REST em <endereço>/api2/json/…, com um token de API
// (Configuration → Access Control → API Token) no cabeçalho
// "Authorization: PBSAPIToken=<utilizador@realm!nome>:<segredo>". O token só vê o que lhe
// derem em Permissions (ex.: o papel Audit em / para ler tudo). O certificado de origem é
// self-signed: em vez de desligar a verificação, guarda-se a impressão digital SHA-256 que o
// PBS mostra no Dashboard (Show Fingerprint) e só se confia nesse certificado.

const TIMEOUT_MS = 10_000;

export interface PbsConnection {
  baseUrl: string;
  tokenId: string;
  tokenSecret: string;
  /** "AA:BB:…" (SHA-256); sem ela, o certificado tem de ser válido. */
  fingerprint?: string | null;
}

export interface PbsVersion {
  version: string;
  release?: string;
  repoid?: string;
}

export interface PbsDatastoreUsage {
  store: string;
  total?: number;
  used?: number;
  avail?: number;
  error?: string;
}

/** Um backup guardado num datastore: "vm"/"ct" e o VMID, ou "host" e o nome. */
export interface PbsSnapshot {
  'backup-type': string;
  'backup-id': string;
  /** Segundos desde 1970. */
  'backup-time': number;
  size?: number;
  verification?: { state?: string };
}

export interface PbsNodeStatus {
  uptime?: number;
  cpu?: number;
  memory?: { used: number; total: number };
}

/** Tira o que se cola a mais: espaços, o caminho e a barra do fim; sem protocolo, https e porta 8007. */
export const normalizePbsUrl = (url: string) => {
  const trimmed = url.trim();
  const hasProtocol = /^[a-z]+:\/\//i.test(trimmed);
  const parsed = new URL(hasProtocol ? trimmed : `https://${trimmed}`);
  if (!hasProtocol && !parsed.port) parsed.port = '8007';
  return `${parsed.protocol}//${parsed.host}`;
};

/** "aa bb:CC…" → "AA:BB:CC:…"; null se não forem 32 bytes em hexadecimal. */
export const normalizePbsFingerprint = (value: string) => {
  const hex = value.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (hex.length !== 64) return null;
  return hex.match(/.{2}/g)!.join(':');
};

/** "utilizador@realm!nome": o id de um token de API do PBS. */
export const isPbsTokenId = (value: string) =>
  /^[^\s@!:]+@[^\s@!:]+![A-Za-z0-9][A-Za-z0-9._-]*$/.test(value.trim());

/** O certificado que o servidor mostra agora (sem o validar): a impressão digital e o PEM. */
export function readPeerCertificate(
  baseUrl: string,
): Promise<{ fingerprint: string; pem: string }> {
  const url = new URL(baseUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return new Promise((resolve, reject) => {
    const socket = connect({
      host,
      port: Number(url.port || 443),
      servername: isIP(host) ? undefined : host,
      rejectUnauthorized: false,
      timeout: TIMEOUT_MS,
    });
    socket.once('secureConnect', () => {
      const raw = socket.getPeerCertificate().raw;
      socket.end();
      if (!raw) {
        reject(
          new AppIntegrationError(
            'APP_UNREACHABLE',
            'O PBS não mostrou nenhum certificado.',
          ),
        );
        return;
      }
      const certificate = new X509Certificate(raw);
      resolve({
        fingerprint: certificate.fingerprint256,
        pem: certificate.toString(),
      });
    });
    socket.once('timeout', () => {
      socket.destroy();
      reject(
        new AppIntegrationError(
          'APP_UNREACHABLE',
          'Não foi possível ligar ao PBS: não respondeu a tempo',
        ),
      );
    });
    socket.once('error', (error: Error) => {
      reject(
        new AppIntegrationError(
          'APP_UNREACHABLE',
          `Não foi possível ligar ao PBS: ${describeFetchError(Object.assign(new Error(error.message), { cause: error }))}`,
        ),
      );
    });
  });
}

/**
 * O agente HTTPS: com impressão digital, confia só no certificado que bate com ela (o próprio
 * certificado passa a ser a única CA, e o nome não conta, porque o certificado foi escolhido
 * pela impressão digital); sem ela, a verificação normal.
 */
async function httpsAgentFor(connection: PbsConnection) {
  if (!connection.fingerprint || !connection.baseUrl.startsWith('https:')) {
    return undefined;
  }
  const certificate = await readPeerCertificate(connection.baseUrl);
  if (certificate.fingerprint !== connection.fingerprint) {
    throw new AppIntegrationError(
      'APP_AUTH_FAILED',
      `O certificado do PBS não bate com a impressão digital guardada (o servidor mostra ${certificate.fingerprint}). Se o certificado mudou, liga-o outra vez com a impressão digital nova.`,
    );
  }
  return new Agent({
    ca: certificate.pem,
    checkServerIdentity: () => undefined,
  });
}

function requestError(error: unknown, path: string): AppIntegrationError {
  if (error instanceof AppIntegrationError) return error;
  const axiosError = error as AxiosError;
  const status = axiosError.response?.status;
  if (status === 401) {
    return new AppIntegrationError(
      'APP_AUTH_FAILED',
      'O PBS recusou o token (o id ou o segredo estão errados, ou o token expirou).',
    );
  }
  if (status === 403) {
    return new AppIntegrationError(
      'APP_AUTH_FAILED',
      `O token não tem permissão para ${path}: dá-lhe o papel Audit em / (Configuration → Access Control → Permissions).`,
    );
  }
  if (status) {
    return new AppIntegrationError(
      'APP_UNREACHABLE',
      `O PBS respondeu ${status} em ${path}.`,
    );
  }
  const code = axiosError.code;
  return new AppIntegrationError(
    'APP_UNREACHABLE',
    `Não foi possível ligar ao PBS: ${describeFetchError(Object.assign(new Error(axiosError.message ?? String(error)), { cause: { code } }))}`,
  );
}

export function createPbsClient(connection: PbsConnection) {
  let agent: Promise<Agent | undefined> | undefined;

  const get = async <T>(path: string): Promise<T> => {
    agent ??= httpsAgentFor(connection);
    try {
      const response = await axios.get<string>(
        `${connection.baseUrl}/api2/json${path}`,
        {
          httpsAgent: await agent,
          headers: {
            Authorization: `PBSAPIToken=${connection.tokenId.trim()}:${connection.tokenSecret.trim()}`,
          },
          timeout: TIMEOUT_MS,
          responseType: 'text',
          transformResponse: (body: string) => body,
        },
      );
      if (looksLikeHtml(response.data)) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          'O endereço respondeu uma página HTML em vez da API do PBS: está certo (ex.: https://192.168.1.20:8007)?',
        );
      }
      const body = JSON.parse(response.data) as { data: T };
      return body.data;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          'A resposta não é JSON: este endereço é mesmo um PBS?',
        );
      }
      throw requestError(error, path);
    }
  };

  return {
    version: () => get<PbsVersion>('/version'),
    datastoreUsage: () => get<PbsDatastoreUsage[]>('/status/datastore-usage'),
    nodeStatus: () => get<PbsNodeStatus>('/nodes/localhost/status'),
    namespaces: (store: string) =>
      get<{ ns: string }[]>(
        `/admin/datastore/${encodeURIComponent(store)}/namespace`,
      ),
    snapshots: (store: string, ns = '') =>
      get<PbsSnapshot[]>(
        `/admin/datastore/${encodeURIComponent(store)}/snapshots${ns ? `?ns=${encodeURIComponent(ns)}` : ''}`,
      ),
  };
}

/** A versão completa a partir do /version: "3.2" + "7" → "3.2.7" (ou a release, se já for completa). */
export const pbsFullVersion = (version: PbsVersion) => {
  const release = version.release?.trim() ?? '';
  if (/^\d+\.\d+\.\d+/.test(release)) return release;
  if (/^\d+$/.test(release) && /^\d+\.\d+$/.test(version.version.trim())) {
    return `${version.version.trim()}.${release}`;
  }
  return version.version.trim();
};

/** A versão instalada do PBS desta conta (para o "Ver atualizações" e o passo do workflow). */
export async function pbsVersion(connection: PbsConnection) {
  return pbsFullVersion(await createPbsClient(connection).version());
}

// As versões novas leem-se no repositório apt público (pbs-no-subscription) da Debian da
// mesma major: o PBS 2 é bullseye, o 3 bookworm e o 4 trixie.
const PBS_DEBIAN: Record<string, string> = {
  '2': 'bullseye',
  '3': 'bookworm',
  '4': 'trixie',
};

export const PBS_RELEASE_NOTES_URL = 'https://pbs.proxmox.com/wiki/Roadmap';

/** A versão mais recente do pacote proxmox-backup-server num índice Packages do apt. */
export function latestPbsPackageVersion(packages: string): string | null {
  let latest: string | null = null;
  for (const block of packages.split(/\n\s*\n/)) {
    if (!/^Package: proxmox-backup-server$/m.test(block)) continue;
    const version = /^Version: (\S+)$/m.exec(block)?.[1];
    if (!version) continue;
    const clean = version.replace(/-\d+$/, '');
    if (!latest || compareDotted(clean, latest) > 0) latest = clean;
  }
  return latest;
}

const compareDotted = (left: string, right: string) => {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff) return diff;
  }
  return 0;
};

/** A mais recente da mesma major da instalada (uma major nova é uma migração de Debian, à parte). */
export async function latestPbsRelease(installed: string) {
  const major = installed.split('.')[0];
  const codename = PBS_DEBIAN[major];
  if (!codename) return null;
  const response = await axios.get<ArrayBuffer>(
    `http://download.proxmox.com/debian/pbs/dists/${codename}/pbs-no-subscription/binary-amd64/Packages.gz`,
    { responseType: 'arraybuffer', timeout: 15_000 },
  );
  const version = latestPbsPackageVersion(
    gunzipSync(Buffer.from(response.data)).toString('utf8'),
  );
  return version ? { version, url: PBS_RELEASE_NOTES_URL } : null;
}
