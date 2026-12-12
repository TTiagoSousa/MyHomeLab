import { Agent } from 'https';
import axios, { AxiosInstance, CreateAxiosDefaults } from 'axios';
import { APP_SENSITIVE_HEADERS } from './sensitiveHeaders';

/** As apps da LAN usam certificados self-signed: aceitam-se. */
export const lanHttpsAgent = new Agent({ rejectUnauthorized: false });

/**
 * O axios de uma app da LAN: aceita certificados self-signed e tira as credenciais
 * (Authorization, x-api-key…) quando um redirect leva a outro host. O resto
 * (baseURL, timeout, cabeçalhos) é de cada cliente.
 */
export function createLanAxios(config: CreateAxiosDefaults): AxiosInstance {
  return axios.create({
    httpsAgent: lanHttpsAgent,
    sensitiveHeaders: APP_SENSITIVE_HEADERS,
    ...config,
  });
}
