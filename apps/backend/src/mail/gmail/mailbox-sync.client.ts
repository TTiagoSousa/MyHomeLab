import {
  GMAIL_API_BASE,
  gmailFetch,
} from 'src/email-rule/google/gmail-api.client';
import { GmailThreadMessage } from './mailbox.client';
import { gmailQuota, gmailQuotaKey } from 'src/email-rule/google/gmailQuota';

/**
 * As chamadas ao Gmail da cópia do Email na base: o perfil (historyId e quantas
 * mensagens há), a lista de ids de todas as mensagens, as mensagens inteiras em lote
 * (até 20 num só pedido HTTP) e o histórico das mudanças desde um historyId.
 */

const BATCH_URL = 'https://gmail.googleapis.com/batch/gmail/v1';

/**
 * Quantas mensagens num lote. O Gmail aceita 100, mas cada uma conta como um pedido em
 * simultâneo e com 50 já recusa parte delas (429, «too many concurrent requests»).
 */
export const MAIL_BATCH_SIZE = 20;

const MAX_BATCH_RETRIES = 5;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const auth = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
});

async function failed(response: Response, what: string): Promise<never> {
  const body = await response.text().catch(() => '');
  throw new Error(`${what}: ${response.status} ${body.slice(0, 200)}`.trim());
}

/** O historyId deixou de existir no Gmail (guarda cerca de uma semana): é preciso copiar tudo de novo. */
export class MailHistoryExpiredError extends Error {
  constructor() {
    super('O histórico do Gmail já não chega a este ponto.');
  }
}

export async function getMailProfile(
  accessToken: string,
): Promise<{ historyId: string; messagesTotal: number }> {
  const response = await gmailFetch(`${GMAIL_API_BASE}/profile`, {
    headers: auth(accessToken),
  });
  if (!response.ok) await failed(response, 'Falha ao ler o perfil do Gmail');
  const data = (await response.json()) as {
    historyId?: string;
    messagesTotal?: number;
  };
  return {
    historyId: data.historyId ?? '',
    messagesTotal: data.messagesTotal ?? 0,
  };
}

/** Uma página de ids de todas as mensagens (com o lixo e o spam), da mais recente para a mais antiga. */
export async function listAllMessageIds(
  accessToken: string,
  pageToken: string | null,
): Promise<{ ids: string[]; nextPageToken: string | null }> {
  const params = new URLSearchParams({
    maxResults: '500',
    includeSpamTrash: 'true',
  });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await gmailFetch(`${GMAIL_API_BASE}/messages?${params}`, {
    headers: auth(accessToken),
  });
  if (!response.ok) await failed(response, 'Falha ao listar as mensagens');
  const data = (await response.json()) as {
    messages?: { id: string }[];
    nextPageToken?: string;
  };
  return {
    ids: (data.messages ?? []).map((message) => message.id),
    nextPageToken: data.nextPageToken ?? null,
  };
}

export interface BatchPart {
  contentId: string;
  status: number;
  body: string;
}

/** O corpo do pedido em lote: um GET por mensagem, cada um com o seu Content-ID. */
export function buildBatchBody(boundary: string, paths: string[]): string {
  return (
    paths
      .map(
        (path, index) =>
          `--${boundary}\r\nContent-Type: application/http\r\nContent-ID: <item${index}>\r\n\r\nGET ${path}\r\n\r\n`,
      )
      .join('') + `--${boundary}--`
  );
}

/** As respostas de um lote: cada parte traz o Content-ID, o estado HTTP e o JSON. */
export function parseBatchResponse(
  contentType: string,
  text: string,
): BatchPart[] {
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (!boundary) return [];
  return text
    .split(`--${boundary}`)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk && chunk !== '--')
    .map((chunk) => {
      const contentId =
        /Content-ID:\s*<?response-([^>\s]+)>?/i.exec(chunk)?.[1] ?? '';
      const status = Number(/HTTP\/[\d.]+\s+(\d{3})/.exec(chunk)?.[1] ?? 0);
      const start = chunk.indexOf('{');
      const end = chunk.lastIndexOf('}');
      return {
        contentId,
        status,
        body: start >= 0 && end > start ? chunk.slice(start, end + 1) : '',
      };
    });
}

/**
 * As mensagens inteiras (formato full), num só pedido HTTP. As que o Gmail limita (429,
 * 403 de quota, 5xx) repetem-se num lote mais pequeno, com espera; as que já não existem
 * (404) ficam de fora. Devolve as encontradas e os ids que deixaram de existir.
 */
export async function batchGetMessages(
  accessToken: string,
  ids: string[],
): Promise<{ messages: GmailThreadMessage[]; missing: string[] }> {
  const messages: GmailThreadMessage[] = [];
  const missing: string[] = [];
  let pending = [...ids];
  let lastRefusal = '';
  for (let attempt = 0; pending.length; attempt += 1) {
    if (attempt > MAX_BATCH_RETRIES) {
      throw new Error(
        `O Gmail não devolveu ${pending.length} mensagem(ns) depois de várias tentativas (${lastRefusal}).`,
      );
    }
    if (attempt) await sleep(1000 * 2 ** attempt);
    const boundary = `mhl_batch_${Date.now().toString(36)}`;
    const response = await gmailFetch(BATCH_URL, {
      method: 'POST',
      headers: {
        ...auth(accessToken),
        'Content-Type': `multipart/mixed; boundary=${boundary}`,
      },
      body: buildBatchBody(
        boundary,
        pending.map(
          (id) =>
            `/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,
        ),
      ),
    });
    if (!response.ok) await failed(response, 'Falha no pedido em lote');
    const parts = parseBatchResponse(
      response.headers.get('content-type') ?? '',
      await response.text(),
    );
    const retry: string[] = [];
    pending.forEach((id, index) => {
      const part = parts.find((item) => item.contentId === `item${index}`);
      if (part?.status === 200 && part.body) {
        messages.push(JSON.parse(part.body) as GmailThreadMessage);
      } else if (part?.status === 404) {
        missing.push(id);
      } else if (
        part &&
        part.status >= 400 &&
        part.status < 500 &&
        part.status !== 429 &&
        part.status !== 403
      ) {
        throw new Error(
          `Falha ao ler a mensagem ${id}: ${part.status} ${part.body.slice(0, 200)}`,
        );
      } else {
        lastRefusal = part
          ? `${part.status} ${part.body.slice(0, 120)}`
          : 'sem resposta';
        retry.push(id);
      }
    });
    if (/^(429|403)\b/.test(lastRefusal) && retry.length) {
      gmailQuota.exceeded(gmailQuotaKey(auth(accessToken)));
    }
    pending = retry;
  }
  return { messages, missing };
}

export interface MailHistoryChanges {
  /** Mensagens novas ou com etiquetas mudadas (vão-se buscar outra vez, inteiras ou só as etiquetas). */
  added: string[];
  deleted: string[];
  /** As etiquetas atuais de mensagens que só mudaram de etiquetas. */
  relabeled: Map<string, string[] | null>;
  historyId: string;
}

interface GmailHistoryRecord {
  messagesAdded?: { message: { id: string; labelIds?: string[] } }[];
  messagesDeleted?: { message: { id: string } }[];
  labelsAdded?: { message: { id: string; labelIds?: string[] } }[];
  labelsRemoved?: { message: { id: string; labelIds?: string[] } }[];
}

/**
 * As mudanças desde o historyId: as mensagens que chegaram, as que foram apagadas de vez
 * e as que mudaram de etiquetas (com as etiquetas que ficaram). Lança
 * MailHistoryExpiredError quando o Gmail já não tem esse ponto.
 */
export async function listMailHistory(
  accessToken: string,
  startHistoryId: string,
): Promise<MailHistoryChanges> {
  const added = new Set<string>();
  const deleted = new Set<string>();
  const relabeled = new Map<string, string[] | null>();
  let historyId = startHistoryId;
  let pageToken: string | null = null;
  do {
    const params = new URLSearchParams({ startHistoryId, maxResults: '500' });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await gmailFetch(`${GMAIL_API_BASE}/history?${params}`, {
      headers: auth(accessToken),
    });
    if (response.status === 404) throw new MailHistoryExpiredError();
    if (!response.ok) await failed(response, 'Falha ao ler o histórico');
    const data = (await response.json()) as {
      history?: GmailHistoryRecord[];
      historyId?: string;
      nextPageToken?: string;
    };
    for (const record of data.history ?? []) {
      for (const { message } of record.messagesAdded ?? []) {
        added.add(message.id);
        deleted.delete(message.id);
      }
      for (const { message } of record.messagesDeleted ?? []) {
        deleted.add(message.id);
        added.delete(message.id);
        relabeled.delete(message.id);
      }
      for (const { message } of [
        ...(record.labelsAdded ?? []),
        ...(record.labelsRemoved ?? []),
      ]) {
        if (!deleted.has(message.id)) {
          relabeled.set(message.id, message.labelIds ?? null);
        }
      }
    }
    historyId = data.historyId ?? historyId;
    pageToken = data.nextPageToken ?? null;
  } while (pageToken);
  for (const id of added) relabeled.delete(id);
  return { added: [...added], deleted: [...deleted], relabeled, historyId };
}
