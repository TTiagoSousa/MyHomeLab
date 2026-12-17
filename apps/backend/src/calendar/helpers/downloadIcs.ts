import { lookup } from 'dns/promises';
import { BlockList, isIP } from 'net';

const FETCH_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
export const ICS_MAX_BYTES = 5 * 1024 * 1024;

/** Nunca: a própria máquina, link-local (onde estão os metadados das clouds) e afins. */
const NEVER = new BlockList();
NEVER.addSubnet('0.0.0.0', 8);
NEVER.addSubnet('127.0.0.0', 8);
NEVER.addSubnet('169.254.0.0', 16);
NEVER.addSubnet('224.0.0.0', 4);
NEVER.addSubnet('240.0.0.0', 4);
NEVER.addAddress('::', 'ipv6');
NEVER.addAddress('::1', 'ipv6');
NEVER.addSubnet('fe80::', 10, 'ipv6');
NEVER.addSubnet('ff00::', 8, 'ipv6');

/** A rede de casa: só o admin (quem gere a máquina) pode subscrever daqui. */
const PRIVATE = new BlockList();
PRIVATE.addSubnet('10.0.0.0', 8);
PRIVATE.addSubnet('172.16.0.0', 12);
PRIVATE.addSubnet('192.168.0.0', 16);
PRIVATE.addSubnet('100.64.0.0', 10);
PRIVATE.addSubnet('fc00::', 7, 'ipv6');

export type AddressKind = 'public' | 'private' | 'blocked';

export function addressKind(address: string): AddressKind {
  const family = isIP(address);
  if (!family) return 'blocked';
  const type = family === 6 ? 'ipv6' : 'ipv4';
  if (NEVER.check(address, type)) return 'blocked';
  if (PRIVATE.check(address, type)) return 'private';
  return 'public';
}

/** Recusa um endereço que resolve para a própria máquina ou (sem allowPrivate) para a rede de casa. */
export async function assertAllowedHost(
  url: URL,
  allowPrivate: boolean,
): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true })).map((entry) => entry.address);
  for (const address of addresses) {
    const kind = addressKind(address);
    if (kind === 'blocked' || (kind === 'private' && !allowPrivate)) {
      throw new Error(
        'Este endereço aponta para a rede interna; só se podem subscrever calendários públicos.',
      );
    }
  }
}

/** Lê o corpo até ao limite e corta logo que passa (sem guardar o resto em memória). */
async function readCapped(response: Response): Promise<string> {
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > ICS_MAX_BYTES)
    throw new Error('O calendário é grande demais (>5 MB).');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > ICS_MAX_BYTES) {
      await reader.cancel();
      throw new Error('O calendário é grande demais (>5 MB).');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Vai buscar o .ics, a ver cada salto (redirects incluídos) antes de o pedir. */
export async function downloadIcs(
  address: string,
  allowPrivate: boolean,
): Promise<string> {
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error('O endereço tem de ser http ou https.');
    await assertAllowedHost(url, allowPrivate);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: 'text/calendar, */*' },
      });
    } catch (error) {
      throw new Error(
        `Não foi possível ir buscar o calendário: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!response.ok)
      throw new Error(`O endereço respondeu ${response.status}.`);
    return readCapped(response);
  }
  throw new Error('O endereço redireciona vezes demais.');
}
