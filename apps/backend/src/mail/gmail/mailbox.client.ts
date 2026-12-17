import {
  GMAIL_API_BASE,
  gmailFetch,
} from 'src/email-rule/google/gmail-api.client';

/**
 * As chamadas ao Gmail que só o Email usa: as conversas com os cabeçalhos ou inteiras, as
 * etiquetas com cor e o envio (upload multipart, até 35 MB). O resto (anexos, lixo, mudar
 * etiquetas) vem dos clientes das regras e do assistente.
 */

const UPLOAD_BASE =
  'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send';

const auth = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
});

async function failed(response: Response, what: string): Promise<never> {
  const body = await response.text().catch(() => '');
  throw new Error(`${what}: ${response.status} ${body.slice(0, 200)}`.trim());
}

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { attachmentId?: string; size?: number; data?: string };
  parts?: GmailPart[];
}

export interface GmailThreadMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

export interface GmailThread {
  id: string;
  messages?: GmailThreadMessage[];
}

export interface GmailLabelFull {
  id: string;
  name: string;
  type?: string;
  color?: { backgroundColor?: string; textColor?: string };
  threadsTotal?: number;
  threadsUnread?: number;
}

export async function listThreadIds(
  accessToken: string,
  options: {
    labelIds: string[];
    q: string;
    pageToken?: string | null;
    max: number;
  },
): Promise<{ ids: string[]; nextPageToken: string | null }> {
  const params = new URLSearchParams({ maxResults: String(options.max) });
  for (const id of options.labelIds) params.append('labelIds', id);
  if (options.q) params.set('q', options.q);
  if (options.pageToken) params.set('pageToken', options.pageToken);
  if (options.labelIds.some((id) => id === 'SPAM' || id === 'TRASH')) {
    params.set('includeSpamTrash', 'true');
  }
  const response = await gmailFetch(`${GMAIL_API_BASE}/threads?${params}`, {
    headers: auth(accessToken),
  });
  if (!response.ok) await failed(response, 'Falha ao ler as conversas');
  const data = (await response.json()) as {
    threads?: { id: string }[];
    nextPageToken?: string;
  };
  return {
    ids: (data.threads ?? []).map((thread) => thread.id),
    nextPageToken: data.nextPageToken ?? null,
  };
}

/** Quantas conversas há numa pesquisa (estimativa do Gmail, chega para os números do topo). */
export async function countThreads(
  accessToken: string,
  q: string,
): Promise<number> {
  const params = new URLSearchParams({ q, maxResults: '1' });
  const response = await gmailFetch(`${GMAIL_API_BASE}/threads?${params}`, {
    headers: auth(accessToken),
  });
  if (!response.ok) await failed(response, 'Falha ao contar as conversas');
  const data = (await response.json()) as { resultSizeEstimate?: number };
  return data.resultSizeEstimate ?? 0;
}

export async function getThread(
  accessToken: string,
  threadId: string,
  format: 'metadata' | 'full',
): Promise<GmailThread> {
  const params = new URLSearchParams({ format });
  if (format === 'metadata') {
    for (const header of ['From', 'To', 'Subject', 'Date']) {
      params.append('metadataHeaders', header);
    }
  }
  const response = await gmailFetch(
    `${GMAIL_API_BASE}/threads/${encodeURIComponent(threadId)}?${params}`,
    { headers: auth(accessToken) },
  );
  if (!response.ok) await failed(response, 'Falha ao ler a conversa');
  return (await response.json()) as GmailThread;
}

export async function listLabelsFull(
  accessToken: string,
): Promise<GmailLabelFull[]> {
  const response = await gmailFetch(`${GMAIL_API_BASE}/labels`, {
    headers: auth(accessToken),
  });
  if (!response.ok) await failed(response, 'Falha ao ler as etiquetas');
  const data = (await response.json()) as { labels?: GmailLabelFull[] };
  return data.labels ?? [];
}

export async function getLabelFull(
  accessToken: string,
  labelId: string,
): Promise<GmailLabelFull> {
  const response = await gmailFetch(
    `${GMAIL_API_BASE}/labels/${encodeURIComponent(labelId)}`,
    { headers: auth(accessToken) },
  );
  if (!response.ok) await failed(response, 'Falha ao ler a etiqueta');
  return (await response.json()) as GmailLabelFull;
}

const labelBody = (changes: { name?: string; color?: string | null }) => ({
  ...(changes.name !== undefined ? { name: changes.name } : {}),
  ...(changes.color !== undefined
    ? {
        color: changes.color
          ? { backgroundColor: changes.color, textColor: '#ffffff' }
          : null,
      }
    : {}),
});

export async function createLabelFull(
  accessToken: string,
  name: string,
  color: string | null,
): Promise<GmailLabelFull> {
  const response = await gmailFetch(`${GMAIL_API_BASE}/labels`, {
    method: 'POST',
    headers: { ...auth(accessToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...labelBody({ name, color }),
      labelListVisibility: 'labelShow',
      messageListVisibility: 'show',
    }),
  });
  if (response.status === 409) {
    throw new Error(`Já existe uma etiqueta «${name}».`);
  }
  if (!response.ok) await failed(response, 'Falha ao criar a etiqueta');
  return (await response.json()) as GmailLabelFull;
}

export async function patchLabelFull(
  accessToken: string,
  labelId: string,
  changes: { name?: string; color?: string | null },
): Promise<GmailLabelFull> {
  const response = await gmailFetch(
    `${GMAIL_API_BASE}/labels/${encodeURIComponent(labelId)}`,
    {
      method: 'PATCH',
      headers: { ...auth(accessToken), 'Content-Type': 'application/json' },
      body: JSON.stringify(labelBody(changes)),
    },
  );
  if (response.status === 409) {
    throw new Error(`Já existe uma etiqueta «${changes.name}».`);
  }
  if (!response.ok) await failed(response, 'Falha ao mudar a etiqueta');
  return (await response.json()) as GmailLabelFull;
}

/** Envia o email (MIME inteiro) pelo upload multipart: aguenta anexos até 35 MB. */
export async function sendMimeMessage(
  accessToken: string,
  mime: Buffer,
  threadId?: string | null,
): Promise<{ id: string; threadId: string }> {
  const boundary = `mhl_send_${Date.now().toString(36)}`;
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(threadId ? { threadId } : {})}\r\n--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n`,
      'utf8',
    ),
    mime,
    Buffer.from(`\r\n--${boundary}--`, 'utf8'),
  ]);
  const response = await gmailFetch(`${UPLOAD_BASE}?uploadType=multipart`, {
    method: 'POST',
    headers: {
      ...auth(accessToken),
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!response.ok) await failed(response, 'Falha ao enviar o email');
  return (await response.json()) as { id: string; threadId: string };
}
