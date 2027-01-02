import { createCipheriv, createDecipheriv } from 'crypto';

// A API não oficial da app RENPHO Health (cloud.renpho.com), como a biblioteca
// renpho-api (GitHub danvaneijck/renpho-api): corpos em AES-128-ECB com uma chave
// fixa da app, que o servidor só aceita com appVersion abaixo de 8.0.0.
const BASE_URL = 'https://cloud.renpho.com';
const KEY = Buffer.from('ed*wijdi$h6fe3ew', 'utf8');
const APP_VERSION = '6.6.0';
const TIMEOUT_MS = 30_000;
const PAGE_SIZE = 50;
const SUCCESS = new Set(['0', '101', '200', '20000']);

// Os tipos de aparelho que a app manda no login (sem eles a RENPHO responde 500).
const DEVICE_TYPES = [
  '00001',
  '00002',
  '00003',
  '00006',
  '00007',
  '00008',
  '00009',
  '00010',
  '00011',
  '00012',
  '00015',
  '00016',
  '00024',
  '00025',
  '00026',
  '00027',
  '00029',
  '00032',
  '00033',
  '00034',
  '00035',
  '00036',
  '00051',
  '00054',
  '00038',
  '00044',
  '00046',
  '00048',
  '00023',
  '00042',
  '00043',
  '00057',
  '00045',
  '00047',
  '00049',
  '00050',
  '00053',
  '00055',
  '00059',
  '00052',
  '00058',
  '00061',
  '00062',
  '00063',
  '00064',
  '00065',
  '00067',
  '00060',
  '00076',
  '00070',
  '00072',
  '00073',
  '00071',
];

/** Um erro da RENPHO; auth = o email, a senha ou o token já não servem. */
export class RenphoError extends Error {
  constructor(
    message: string,
    readonly auth = false,
  ) {
    super(message);
  }
}

export interface RenphoSession {
  token: string;
  userId: string;
}

export interface RenphoDevice {
  mac: string;
  name: string | null;
  model: string | null;
}

export interface RenphoLogin extends RenphoSession {
  accountName: string | null;
  expiresAt: Date | null;
  devices: RenphoDevice[];
}

/** Uma medição da balança, com os nomes da API (0 = não medido). */
export interface RenphoMeasurement {
  id: string;
  timeStamp: number;
  mac?: string | null;
  weight?: number | null;
  bmi?: number | null;
  bodyfat?: number | null;
  subfat?: number | null;
  visfat?: number | null;
  muscle?: number | null;
  sinew?: number | null;
  bone?: number | null;
  fatFreeWeight?: number | null;
  bmr?: number | null;
  water?: number | null;
  protein?: number | null;
  bodyage?: number | null;
}

const AUTH_CODES = new Set(['104', '106', '20001', '401', '403']);

const encrypt = (payload: unknown) => {
  const cipher = createCipheriv('aes-128-ecb', KEY, null);
  return Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]).toString('base64');
};

// Os ids da RENPHO passam 2^53: lidos como número perdiam os últimos dígitos.
const decrypt = (data: string): unknown => {
  const decipher = createDecipheriv('aes-128-ecb', KEY, null);
  const text = Buffer.concat([
    decipher.update(Buffer.from(data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(
    text.replace(/([:[,]\s*)(-?\d{16,})(?=\s*[,\]}])/g, '$1"$2"'),
  );
};

async function post(
  endpoint: string,
  payload: unknown,
  session?: RenphoSession,
): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    appVersion: APP_VERSION,
    platform: 'android',
  };
  if (session) {
    headers.token = session.token;
    headers.userId = session.userId;
  }
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ encryptData: encrypt(payload) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new RenphoError('A RENPHO não respondeu. Tenta mais tarde.');
  }
  const body = (await response.json().catch(() => null)) as {
    code?: string | number;
    msg?: string;
    message?: string;
    data?: string;
  } | null;
  if (!body || body.code == null) {
    throw new RenphoError(
      `A RENPHO respondeu com erro (HTTP ${response.status}).`,
    );
  }
  const code = String(body.code);
  if (!SUCCESS.has(code) && body.msg !== 'success') {
    const text = body.msg || body.message || 'sem mensagem';
    throw new RenphoError(
      `RENPHO: ${text} (código ${code}).`,
      AUTH_CODES.has(code),
    );
  }
  return body.data ? decrypt(body.data) : null;
}

/** A data de fim de um JWT (o campo exp), se se conseguir ler. */
const jwtExpiry = (token: string): Date | null => {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
    ) as { exp?: number };
    return payload.exp ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
};

/** Entra na conta. Termina a sessão da app RENPHO no telemóvel. */
export async function renphoLogin(
  email: string,
  password: string,
): Promise<RenphoLogin> {
  const data = (await post('renpho-aggregation/user/login', {
    questionnaire: {},
    login: {
      password,
      areaCode: 'US',
      appRevision: APP_VERSION,
      cellphoneType: 'MyHomeLab',
      systemType: '11',
      email,
      platform: 'android',
    },
    bindingList: { deviceTypes: DEVICE_TYPES },
  })) as {
    login?: { token?: string; id?: string | number; accountName?: string };
    bindingList?: Record<string, Array<Record<string, unknown>>>;
  } | null;
  const token = data?.login?.token;
  if (!token || data?.login?.id == null) {
    throw new RenphoError(
      'A RENPHO não devolveu sessão: confirma o email e a senha.',
      true,
    );
  }
  const bound = [
    ...(data.bindingList?.bluetooth ?? []),
    ...(data.bindingList?.wifi ?? []),
  ];
  return {
    token,
    userId: String(data.login.id),
    accountName: data.login.accountName ?? null,
    expiresAt: jwtExpiry(token),
    devices: bound
      .filter((device) => typeof device.mac === 'string')
      .map((device) => ({
        mac: device.mac as string,
        name: (device.deviceName as string) || null,
        model: (device.deviceModel as string) || null,
      })),
  };
}

/** As tabelas onde estão as medições da conta (a RENPHO reparte por 24). */
async function tableNames(session: RenphoSession): Promise<string[]> {
  const data = (await post(
    'renpho-aggregation/device/countV2',
    { names: ['scale', 'compositionScale'] },
    session,
  )) as Record<
    string,
    Array<{ tableName?: string; userIds?: unknown[] }>
  > | null;
  const tables = [...(data?.scale ?? []), ...(data?.compositionScale ?? [])]
    .filter((table) =>
      (table.userIds ?? []).map(String).includes(session.userId),
    )
    .map((table) => table.tableName)
    .filter((name): name is string => !!name);
  if (tables.length) return [...new Set(tables)];
  return [`measurements_info_${Number(BigInt(session.userId) % 24n)}`];
}

async function pages(
  endpoint: string,
  tableName: string,
  session: RenphoSession,
): Promise<RenphoMeasurement[]> {
  const rows: RenphoMeasurement[] = [];
  const seen = new Set<string>();
  for (let pageNum = 1; pageNum <= 200; pageNum++) {
    const data = await post(
      endpoint,
      { pageNum, pageSize: PAGE_SIZE, userIds: [session.userId], tableName },
      session,
    );
    const page = (Array.isArray(data) ? data : []) as RenphoMeasurement[];
    const fresh = page.filter((row) => {
      const key = String(row.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    rows.push(...fresh);
    if (page.length < PAGE_SIZE || !fresh.length) break;
  }
  return rows;
}

/** Todas as medições da balança da conta, das tabelas novas e das antigas. */
export async function renphoMeasurements(
  session: RenphoSession,
): Promise<RenphoMeasurement[]> {
  const byId = new Map<string, RenphoMeasurement>();
  for (const table of await tableNames(session)) {
    for (const endpoint of [
      'RenphoHealth/scale/queryBodyCompositionMeasureData',
      'RenphoHealth/scale/queryAllMeasureDataList',
    ]) {
      for (const row of await pages(endpoint, table, session)) {
        if (row.id != null && row.timeStamp) byId.set(String(row.id), row);
      }
    }
  }
  return [...byId.values()];
}
