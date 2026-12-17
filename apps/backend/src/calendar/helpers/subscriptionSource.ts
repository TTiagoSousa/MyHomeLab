import { CALENDAR_SUBSCRIPTION_PRESETS } from '@myhomelab/shared';
import { decryptToken, encryptToken } from 'src/utils/crypto/token-cipher';

const PLAIN_URL = /^https?:\/\//i;

/**
 * O endereço de uma subscrição guarda-se cifrado: o link privado de um calendário (o
 * «endereço secreto» do Google) é uma credencial.
 */
export const sealSourceUrl = (url: string) => encryptToken(url);

/** O endereço guardado em claro (os antigos, de antes da cifra, ainda vêm em texto). */
export const openSourceUrl = (stored: string) =>
  PLAIN_URL.test(stored) ? stored : decryptToken(stored);

export const isPlainSourceUrl = (stored: string) => PLAIN_URL.test(stored);

/**
 * O que o site mostra do endereço: os públicos da lista inteiros (para os marcar como já
 * subscritos), os outros só com o servidor.
 */
export function maskSourceUrl(stored: string | null): string | null {
  if (!stored) return null;
  let url: string;
  try {
    url = openSourceUrl(stored);
  } catch {
    return '…';
  }
  if (CALENDAR_SUBSCRIPTION_PRESETS.some((preset) => preset.url === url))
    return url;
  try {
    return `${new URL(url).origin}/…`;
  } catch {
    return '…';
  }
}
