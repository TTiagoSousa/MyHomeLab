import { createHash, randomInt } from 'node:crypto';
import { connect as tcpConnect } from 'node:net';
import WebSocket from 'ws';

/**
 * O SONOFF Dongle-M (coordenador Zigbee: ESP32 + EFR32MG24, por Ethernet). O painel web dele
 * fala por WebSocket em /api/ws, com mensagens { method, seq, data }: os pedidos levam um
 * `seq` e a resposta volta com o mesmo; o resto são notificações que o dongle empurra.
 * O protocolo foi lido do painel web: aqui só se LÊ — nunca se manda nenhum Set*, Reboot,
 * Reset ou Upload (a única exceção é o Sys.SetLoginState, que é a própria entrada).
 * O dongle aceita poucas ligações ao mesmo tempo: abre-se, lê-se e fecha-se logo.
 */

/** A porta da rede Zigbee (o Home Assistant e o Zigbee2MQTT ligam-se aqui). */
export const ZIGBEE_DONGLE_PORT = 6638;

/** O utilizador da página do dongle (não se escolhe). */
export const ZIGBEE_DONGLE_USERNAME = 'admin';

const TOTAL_TIMEOUT_MS = 8_000;
const COLLECT_MS = 4_000;
const PROBE_TIMEOUT_MS = 3_000;

/** Os pedidos de leitura que se fazem depois de entrar (nunca um Set*). */
const READ_METHODS = [
  'Device.GetMg24Info',
  'Device.GetNotificationHistory',
] as const;

/** As notificações que o dongle empurra depois de entrar. */
const NOTIFY_METHODS = [
  'Device.InfoNotify',
  'Device.Mg24InfoNotify',
  'Network.InfoNotify',
  'Device.FirmwareInfoNotify',
] as const;

export class ZigbeeDongleError extends Error {
  constructor(
    message: string,
    /** O dongle pede password e não há nenhuma guardada. */
    readonly passwordRequired = false,
  ) {
    super(message);
  }
}

/** http://IP ou um nome → "http://host[:porta]" (sem caminho nem barra no fim). */
export function normalizeZigbeeDongleUrl(raw: string): string {
  const text = raw.trim();
  const withScheme = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  const url = new URL(withScheme);
  return `${url.protocol}//${url.host}`;
}

/** O endereço do WebSocket do painel: ws://host/api/ws (wss com https). */
export const zigbeeDongleSocketUrl = (baseUrl: string) => {
  const url = new URL(normalizeZigbeeDongleUrl(baseUrl));
  return `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}/api/ws`;
};

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

const ALPHANUMERIC =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** 8 letras e números ao acaso, como o painel faz. */
export const newCnonce = () =>
  Array.from(
    { length: 8 },
    () => ALPHANUMERIC[randomInt(ALPHANUMERIC.length)],
  ).join('');

/** A resposta do digest do login (SHA-256, como o painel do dongle a calcula). */
export function zigbeeDongleDigest(input: {
  username: string;
  realm: string;
  password: string;
  nonce: string;
  cnonce: string;
  qop: string;
}): string {
  const ha1 = sha256(`${input.username}:${input.realm}:${input.password}`);
  const ha2 = sha256('dummy_method:dummy_uri');
  return sha256(`${ha1}:${input.nonce}:${input.cnonce}:${input.qop}:${ha2}`);
}

export interface ZigbeeDongleMessage {
  method?: string;
  seq?: number;
  error?: number;
  data?: unknown;
}

/** Um frame do dongle: texto JSON ou os mesmos bytes em UTF-8. Lixo → null. */
export function parseZigbeeDongleFrame(
  frame: unknown,
): ZigbeeDongleMessage | null {
  let text: string;
  if (typeof frame === 'string') text = frame;
  else if (Buffer.isBuffer(frame)) text = frame.toString('utf8');
  else if (frame instanceof ArrayBuffer)
    text = Buffer.from(frame).toString('utf8');
  else if (ArrayBuffer.isView(frame))
    text = Buffer.from(
      frame.buffer,
      frame.byteOffset,
      frame.byteLength,
    ).toString('utf8');
  else if (Array.isArray(frame) && frame.every((part) => Buffer.isBuffer(part)))
    text = Buffer.concat(frame).toString('utf8');
  else return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** O mínimo de um WebSocket que o cliente usa (o do `ws`; nos testes, um falso). */
export interface ZigbeeDongleSocket {
  on(event: 'open', listener: () => void): unknown;
  on(event: 'message', listener: (data: unknown) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  send(text: string): void;
  close(): void;
}

export type ZigbeeDongleSocketFactory = (url: string) => ZigbeeDongleSocket;

const defaultSocket: ZigbeeDongleSocketFactory = (url) =>
  new WebSocket(url, {
    rejectUnauthorized: false,
    handshakeTimeout: 5_000,
    maxPayload: 4 * 1024 * 1024,
  });

/** Tudo o que se leu numa ligação, cru (os nomes dos campos não estão documentados). */
export interface ZigbeeDongleRaw {
  auth: Record<string, unknown> | null;
  notifications: Record<string, unknown>;
  replies: Record<string, unknown>;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * Abre o WebSocket, entra (com a password, se o dongle a pedir), junta as notificações e as
 * respostas às leituras durante uns segundos e fecha. Falha se o dongle não deixar entrar.
 */
export function readZigbeeDongle(
  options: { baseUrl: string; password?: string | null },
  createSocket: ZigbeeDongleSocketFactory = defaultSocket,
  timing = { totalMs: TOTAL_TIMEOUT_MS, collectMs: COLLECT_MS },
): Promise<ZigbeeDongleRaw> {
  return new Promise((resolve, reject) => {
    const raw: ZigbeeDongleRaw = { auth: null, notifications: {}, replies: {} };
    const pending = new Map<number, string>();
    let loginSeq: number | null = null;
    let collecting = false;
    let settled = false;
    let lastSeq = Date.now();
    let collectTimer: NodeJS.Timeout | undefined;
    let socket: ZigbeeDongleSocket | undefined;

    const nextSeq = () => (lastSeq = Math.max(lastSeq + 1, Date.now()));

    const finish = (error: Error | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      clearTimeout(collectTimer);
      try {
        socket?.close();
      } catch {
        // Fechar um socket que já caiu não interessa.
      }
      if (error) reject(error);
      else resolve(raw);
    };

    const totalTimer = setTimeout(
      () =>
        collecting
          ? finish(null)
          : finish(new ZigbeeDongleError('O dongle não respondeu a tempo.')),
      timing.totalMs,
    );

    /** Manda um pedido; `expect` guarda o seq antes de mandar (a resposta pode vir logo). */
    const send = (
      method: string,
      data: Record<string, unknown>,
      expect: (seq: number) => void,
    ) => {
      const seq = nextSeq();
      expect(seq);
      socket?.send(JSON.stringify({ method, seq, data }));
    };

    /** Já se leu tudo o que se esperava: não vale a pena esperar o resto do tempo. */
    const complete = () =>
      NOTIFY_METHODS.every((method) => method in raw.notifications) &&
      pending.size === 0;

    const startCollecting = () => {
      if (collecting) return;
      collecting = true;
      for (const method of READ_METHODS) {
        if (settled) return;
        send(method, {}, (seq) => pending.set(seq, method));
      }
      collectTimer = setTimeout(() => finish(null), timing.collectMs);
    };

    const onAuth = (data: Record<string, unknown>) => {
      raw.auth = data;
      if (data.connectionLimitReached) {
        return finish(
          new ZigbeeDongleError(
            'O dongle já tem o máximo de ligações abertas (fecha o painel dele noutro browser).',
          ),
        );
      }
      if (data.passwordInitRequired) {
        return finish(
          new ZigbeeDongleError(
            'O dongle ainda não tem password definida: define-a no painel dele.',
          ),
        );
      }
      if (data.passwordRequired !== true) return startCollecting();
      if (!options.password) {
        return finish(
          new ZigbeeDongleError(
            'O dongle pede password: indica a password do painel dele.',
            true,
          ),
        );
      }
      const realm = typeof data.realm === 'string' ? data.realm : '';
      const nonce = typeof data.nonce === 'string' ? data.nonce : '';
      const qop = typeof data.qop === 'string' ? data.qop : 'auth';
      const cnonce = newCnonce();
      send(
        'Sys.SetLoginState',
        {
          username: ZIGBEE_DONGLE_USERNAME,
          realm,
          nonce,
          cnonce,
          qop,
          response: zigbeeDongleDigest({
            username: ZIGBEE_DONGLE_USERNAME,
            realm,
            password: options.password,
            nonce,
            cnonce,
            qop,
          }),
          algorithm: data.algorithm ?? 'SHA-256',
        },
        (seq) => (loginSeq = seq),
      );
    };

    const onMessage = (message: ZigbeeDongleMessage) => {
      if (message.method === 'Sys.AuthRequiredNotify') {
        return onAuth(asRecord(message.data) ?? {});
      }
      if (loginSeq !== null && message.seq === loginSeq) {
        loginSeq = null;
        if (message.error !== 0) {
          return finish(new ZigbeeDongleError('Password do dongle errada.'));
        }
        return startCollecting();
      }
      if (typeof message.seq === 'number' && pending.has(message.seq)) {
        const method = pending.get(message.seq)!;
        pending.delete(message.seq);
        if (!message.error) raw.replies[method] = message.data ?? null;
      } else if (message.method) {
        raw.notifications[message.method] = message.data ?? null;
      }
      if (collecting && complete()) finish(null);
    };

    try {
      socket = createSocket(zigbeeDongleSocketUrl(options.baseUrl));
    } catch (error) {
      clearTimeout(totalTimer);
      reject(
        new ZigbeeDongleError(
          `Endereço do dongle inválido: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
      return;
    }
    socket.on('message', (frame) => {
      const message = parseZigbeeDongleFrame(frame);
      if (message && !settled) onMessage(message);
    });
    socket.on('error', (error) =>
      finish(
        collecting
          ? null
          : new ZigbeeDongleError(`O dongle não respondeu: ${error.message}`),
      ),
    );
    socket.on('close', () =>
      finish(
        collecting
          ? null
          : new ZigbeeDongleError('O dongle fechou a ligação antes de entrar.'),
      ),
    );
  });
}

/** O painel web responde (GET /)? */
export async function zigbeeDongleHttpUp(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${normalizeZigbeeDongleUrl(baseUrl)}/`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.status < 500;
  } catch {
    return false;
  }
}

/** A porta Zigbee (6638) aceita ligações? Liga e fecha logo, sem mandar nada. */
export function zigbeeDonglePortOpen(
  baseUrl: string,
  port = ZIGBEE_DONGLE_PORT,
): Promise<boolean> {
  return new Promise((resolve) => {
    let host: string;
    try {
      host = new URL(normalizeZigbeeDongleUrl(baseUrl)).hostname;
    } catch {
      return resolve(false);
    }
    const socket = tcpConnect({ host, port });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(PROBE_TIMEOUT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Vê se o dongle está lá sem entrar: primeiro o painel web; a porta Zigbee só se o painel
 * não responder (a porta é a do Home Assistant/Zigbee2MQTT e não se lhe toca sem precisar).
 */
export async function probeZigbeeDongle(baseUrl: string) {
  const http = await zigbeeDongleHttpUp(baseUrl);
  const zigbeePort = http ? null : await zigbeeDonglePortOpen(baseUrl);
  return { http, zigbeePort, up: http || zigbeePort === true };
}
