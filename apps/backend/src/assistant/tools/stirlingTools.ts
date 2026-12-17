import { randomUUID } from 'crypto';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import {
  StirlingFile,
  StirlingOperation,
  createStirlingClient,
} from 'src/stirling/stirling.client';
import { createPaperlessClient } from 'src/paperless/paperless.client';
import { createNextcloudFiles } from 'src/backup/helpers/nextcloudFiles';
import { paperlessTarget } from './paperlessTools';
import { nextcloudTarget } from './nextcloudTools';

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const hostOf = (url: string | null) => {
  try {
    return url ? new URL(url).host : '?';
  } catch {
    return '?';
  }
};

const accountLabel = (account: ConnectedAccount) =>
  `${account.displayName ?? 'Stirling-PDF'} (${hostOf(account.baseUrl)})`;

const describeError = (error: unknown) =>
  error instanceof AppIntegrationError || error instanceof Error
    ? error.message
    : String(error);

export const safely = async (work: () => Promise<string>) => {
  try {
    return await work();
  } catch (error) {
    return `Falhou: ${describeError(error)}`;
  }
};

const size = (bytes: number) =>
  bytes >= 1024 ** 2
    ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** O Stirling-PDF a usar: o único, ou o que bate com o nome ou o endereço pedido. */
export async function stirlingTarget(
  repository: PrismaConnectedAccountRepository,
  userId: string,
  wanted?: string,
): Promise<ConnectedAccount | string> {
  const accounts = (
    await repository.findAllByUser(userId, ConnectionProvider.STIRLING_PDF)
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    return 'Não há nenhum Stirling-PDF ligado. Liga-o em Apps ligadas → Stirling-PDF.';
  }
  const matches = wanted?.trim()
    ? accounts.filter((account) =>
        normalize(accountLabel(account)).includes(normalize(wanted)),
      )
    : accounts;
  if (matches.length !== 1) {
    return `Diz qual o Stirling-PDF: ${accounts.map(accountLabel).join(', ')}.`;
  }
  return matches[0];
}

const clientOf = (account: ConnectedAccount) =>
  createStirlingClient(account.baseUrl ?? '', account.accessToken ?? '');

// ── Os resultados guardados (para encadear operações) ─────────────────────

const RESULT_TTL_MS = 2 * 60 * 60_000;
const RESULTS_PER_USER = 20;
interface KeptResult {
  file: StirlingFile;
  createdAt: number;
  from: string;
}

/** Os PDFs guardados ficam na memória: no total, por utilizador, não passam disto. */
const RESULT_BYTES_PER_USER = 200 * 1024 * 1024;

const results = new Map<string, Map<string, KeptResult>>();

/** Tira os que passaram as 2 horas (e os utilizadores sem nenhum). */
function dropExpired(now = Date.now()) {
  for (const [userId, mine] of results) {
    for (const [id, entry] of mine) {
      if (now - entry.createdAt > RESULT_TTL_MS) mine.delete(id);
    }
    if (!mine.size) results.delete(userId);
  }
}

// Sem isto, os resultados de quem não volta a usar o Stirling ficavam na memória
// para sempre (só se limpavam ao guardar outro).
setInterval(() => dropExpired(), 10 * 60_000).unref();

const bytesOf = (mine: Map<string, KeptResult>) =>
  [...mine.values()].reduce((sum, entry) => sum + entry.file.data.length, 0);

function keep(userId: string, file: StirlingFile, from: string): string {
  dropExpired();
  const mine = results.get(userId) ?? new Map<string, KeptResult>();
  results.set(userId, mine);
  const now = Date.now();
  while (
    mine.size &&
    (mine.size >= RESULTS_PER_USER ||
      bytesOf(mine) + file.data.length > RESULT_BYTES_PER_USER)
  ) {
    mine.delete(mine.keys().next().value as string);
  }
  const id = `r-${randomUUID().slice(0, 8)}`;
  mine.set(id, { file, createdAt: now, from });
  return id;
}

const kept = (userId: string, id: string) => {
  const entry = results.get(userId)?.get(id.trim());
  return entry && Date.now() - entry.createdAt <= RESULT_TTL_MS ? entry : null;
};

export function listResults(userId: string): string {
  const mine = [...(results.get(userId)?.entries() ?? [])].filter(
    ([, entry]) => Date.now() - entry.createdAt <= RESULT_TTL_MS,
  );
  if (!mine.length) return 'Não há resultados guardados (ficam 2 horas).';
  return mine
    .map(
      ([id, entry]) =>
        `${id}: ${entry.file.name} (${size(entry.file.data.length)}) — de ${entry.from}`,
    )
    .join('\n');
}

// ── O que se vê ───────────────────────────────────────────────────────────

let cachedOps: { at: number; key: string; ops: StirlingOperation[] } | null =
  null;

async function operationsOf(account: ConnectedAccount) {
  const key = `${account.id}:${account.appVersion ?? ''}`;
  if (
    cachedOps &&
    cachedOps.key === key &&
    Date.now() - cachedOps.at < 3_600_000
  ) {
    return cachedOps.ops;
  }
  const ops = await clientOf(account).operations();
  cachedOps = { at: Date.now(), key, ops };
  return ops;
}

export async function overview(account: ConnectedAccount): Promise<string> {
  const client = clientOf(account);
  const [status, ops, disabled, mcp] = await Promise.all([
    client.status(),
    operationsOf(account),
    client.disabledEndpoints().catch(() => null),
    client.mcpProbe(),
  ]);
  const byTag = new Map<string, number>();
  for (const op of ops) byTag.set(op.tag, (byTag.get(op.tag) ?? 0) + 1);
  const off = disabled
    ? Object.entries(disabled)
        .filter(([, enabled]) => enabled === false)
        .map(([name]) => name)
    : [];
  return [
    `${accountLabel(account)}: ${status.status}, versão ${status.version}${account.appLatestVersion ? ` (há a ${account.appLatestVersion})` : ''}.`,
    `Operações: ${ops.length} — ${[...byTag].map(([tag, count]) => `${tag} ${count}`).join(', ')}.`,
    off.length
      ? `Desligadas no servidor: ${off.slice(0, 30).join(', ')}.`
      : 'Nenhuma operação desligada no servidor.',
    'tools' in mcp
      ? `MCP: ligado (${mcp.tools.length} ferramentas em ${clientOf(account).mcpUrl()}; no Claude Code chegam como mcp__stirling__*).`
      : `MCP: ${mcp.detail} Liga-se na página da app (Ligar MCP, com chave de administrador).`,
    'Para correr: stirling_operations para encontrar, stirling_describe para os parâmetros e stirling_run com os ficheiros (Paperless, Nextcloud ou um resultado anterior).',
  ].join('\n');
}

export async function listOperations(
  account: ConnectedAccount,
  search?: string,
): Promise<string> {
  const ops = await operationsOf(account);
  const words = normalize(search ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const found = words.length
    ? ops.filter((op) => {
        const text = normalize(
          `${op.path} ${op.tag} ${op.summary} ${op.description ?? ''}`,
        );
        return words.every((word) => text.includes(word));
      })
    : ops;
  if (!found.length)
    return `Nenhuma operação com "${search}". Tenta outra palavra (ex.: compress, ocr, merge, split, convert).`;
  return [
    `${found.length} operações${search ? ` com "${search}"` : ''}:`,
    ...found.slice(0, 120).map((op) => `- ${op.path} — ${op.summary}`),
  ].join('\n');
}

export async function describeOperation(
  account: ConnectedAccount,
  path: string,
): Promise<string> {
  const op = (await operationsOf(account)).find(
    (entry) => entry.path === path.trim().replace(/^\/?(api\/v1\/)?/, ''),
  );
  if (!op)
    return `Não há a operação "${path}". Vê a lista com stirling_operations.`;
  return [
    `${op.path} — ${op.summary}`,
    op.description ? op.description : '',
    'Parâmetros:',
    ...op.parameters.map((param) =>
      [
        `- ${param.name}${param.required ? ' (obrigatório)' : ''}: ${param.file ? (param.file.many ? 'ficheiros' : 'ficheiro') : param.type}`,
        param.enum?.length ? `valores: ${param.enum.join(', ')}` : '',
        param.default !== undefined
          ? `por omissão ${JSON.stringify(param.default)}`
          : '',
        param.description ? `— ${param.description}` : '',
      ]
        .filter(Boolean)
        .join(' '),
    ),
  ]
    .filter(Boolean)
    .join('\n');
}

// ── Correr uma operação ───────────────────────────────────────────────────

export interface StirlingInput {
  /** O campo de ficheiro (sem isto, o primeiro da operação). */
  field?: string;
  paperless_id?: number;
  paperless?: string;
  /** No Paperless: o original em vez do arquivado (com OCR). */
  original?: boolean;
  nextcloud_path?: string;
  nextcloud?: string;
  /** Um resultado anterior (r-xxxxxxxx). */
  result?: string;
  /** Um ficheiro que ele mandou no chat (o id). */
  chat_file?: string;
}

export interface StirlingSave {
  paperless?: { title?: string; account?: string };
  nextcloud?: { path: string; account?: string };
  /** Devolve o resultado na conversa (ele descarrega-o no chat). */
  chat?: boolean;
}

/** Os ficheiros do chat: os que ele mandou (entrada) e a resposta (saída). */
export interface StirlingChat {
  load(id: string): Promise<StirlingFile>;
  /** Junta o ficheiro à resposta; null quando não há conversa (num disparo). */
  share(file: StirlingFile): Promise<string | null>;
}

async function nextcloudFiles(
  repository: PrismaConnectedAccountRepository,
  userId: string,
  wanted?: string,
) {
  const account = await nextcloudTarget(repository, userId, wanted);
  if (typeof account === 'string') throw new Error(account);
  const base = (account.baseUrl ?? account.caldavUrl ?? '')
    .replace(/\/remote\.php\/.*$/i, '')
    .replace(/\/+$/, '');
  const files = createNextcloudFiles(
    base,
    account.caldavUsername ?? '',
    account.caldavPassword ?? '',
  );
  const { userId: davUser } = await files.account();
  return { files, davUser };
}

async function loadInput(
  repository: PrismaConnectedAccountRepository,
  userId: string,
  input: StirlingInput,
  chat?: StirlingChat,
): Promise<{ file: StirlingFile; from: string }> {
  if (input.chat_file) {
    if (!chat) throw new Error('Aqui não há ficheiros do chat.');
    const file = await chat.load(input.chat_file.trim());
    return { file, from: `chat «${file.name}»` };
  }
  if (input.result) {
    const entry = kept(userId, input.result);
    if (!entry)
      throw new Error(
        `O resultado ${input.result} já não existe (ficam 2 horas).`,
      );
    return { file: entry.file, from: input.result };
  }
  if (input.paperless_id) {
    const account = await paperlessTarget(repository, userId, input.paperless);
    if (typeof account === 'string') throw new Error(account);
    const file = await createPaperlessClient(
      account.baseUrl ?? '',
      account.accessToken ?? '',
    ).download(input.paperless_id, input.original === true);
    return { file, from: `Paperless #${input.paperless_id}` };
  }
  if (input.nextcloud_path) {
    const { files, davUser } = await nextcloudFiles(
      repository,
      userId,
      input.nextcloud,
    );
    const path = input.nextcloud_path.replace(/^\/+/, '');
    const { data, contentType } = await files.download(davUser, path);
    return {
      file: {
        name: path.split('/').pop() || 'ficheiro.pdf',
        data,
        contentType,
      },
      from: `Nextcloud /${path}`,
    };
  }
  throw new Error(
    'Cada ficheiro vem de chat_file, paperless_id, nextcloud_path ou result.',
  );
}

const SECRET =
  /pass(word)?|secret|api.?key|token|private|credential|premium\.key/i;

export async function runOperation(
  account: ConnectedAccount,
  repository: PrismaConnectedAccountRepository,
  userId: string,
  input: {
    operation: string;
    inputs?: StirlingInput[];
    parameters?: Record<string, unknown>;
    save?: StirlingSave;
  },
  chat?: StirlingChat,
): Promise<string> {
  const path = input.operation.trim().replace(/^\/?(api\/v1\/)?/, '');
  const ops = await operationsOf(account);
  // Aceita também o nome curto do MCP do Stirling (compress-pdf → misc/compress-pdf).
  const op =
    ops.find((entry) => entry.path === path) ??
    ops.find((entry) => entry.path.endsWith(`/${path}`));
  if (!op)
    return `Não há a operação "${input.operation}". Vê a lista com stirling_operations.`;
  const fileParams = op.parameters.filter((param) => param.file);
  const inputs = input.inputs ?? [];
  if (fileParams.length && !inputs.length) {
    return `${op.path} precisa de ${fileParams.map((param) => param.name).join(', ')}: passa os ficheiros em inputs (chat_file, paperless_id, nextcloud_path ou result).`;
  }
  const files: { field: string; file: StirlingFile }[] = [];
  const from: string[] = [];
  for (const item of inputs) {
    const field = item.field ?? fileParams[0]?.name ?? 'fileInput';
    const param = fileParams.find((entry) => entry.name === field);
    if (
      param &&
      !param.file?.many &&
      files.some((entry) => entry.field === field)
    ) {
      return `${field} só aceita um ficheiro: corre a operação uma vez por ficheiro (ou usa uma que junte, ex.: general/merge-pdfs).`;
    }
    const loaded = await loadInput(repository, userId, item, chat);
    files.push({ field, file: loaded.file });
    from.push(loaded.from);
  }
  const fields = { ...(input.parameters ?? {}) };
  const missing = op.parameters.filter(
    (param) =>
      param.required &&
      !param.file &&
      fields[param.name] === undefined &&
      param.default === undefined,
  );
  if (missing.length) {
    return `Faltam parâmetros obrigatórios de ${op.path}: ${missing.map((param) => param.name).join(', ')} (vê com stirling_describe).`;
  }
  const result = await clientOf(account).run(op.path, fields, files);
  if (result.kind === 'text') {
    return `${op.path} respondeu:\n${result.text}`;
  }
  const label = `${op.path} de ${from.join(' + ') || 'nada'}`;
  const id = keep(userId, result.file, label);
  const lines = [
    `Feito: ${result.file.name} (${size(result.file.data.length)}${files[0] ? `; antes ${size(files[0].file.data.length)}` : ''}). Guardado como ${id} durante 2 horas (usa-o como input noutra operação).`,
  ];
  return saveResult(
    repository,
    userId,
    result.file,
    id,
    input.save,
    chat,
    lines,
  );
}

/** Grava um resultado onde ele pediu: no chat, no Paperless (documento novo) ou no Nextcloud. */
async function saveResult(
  repository: PrismaConnectedAccountRepository,
  userId: string,
  file: StirlingFile,
  id: string,
  save: StirlingSave | undefined,
  chat: StirlingChat | undefined,
  lines: string[],
): Promise<string> {
  if (save?.chat) {
    const shared = chat ? await chat.share(file) : null;
    lines.push(
      shared
        ? `Juntei ${file.name} à resposta: ele descarrega-o no chat.`
        : 'Não há uma conversa onde pôr o ficheiro (isto é um disparo): grava-o no Paperless ou no Nextcloud.',
    );
  }
  if (save?.paperless) {
    const target = await paperlessTarget(
      repository,
      userId,
      save.paperless.account,
    );
    if (typeof target === 'string') {
      lines.push(`Não guardei no Paperless: ${target}`);
      return lines.join('\n');
    }
    const task = await createPaperlessClient(
      target.baseUrl ?? '',
      target.accessToken ?? '',
    ).upload(file, save.paperless.title);
    lines.push(
      `Enviado para o Paperless como um documento novo (tarefa ${String(task)}); o original ficou como estava.`,
    );
  }
  if (save?.nextcloud) {
    const { files: dav, davUser } = await nextcloudFiles(
      repository,
      userId,
      save.nextcloud.account,
    );
    const target = save.nextcloud.path.replace(/^\/+/, '');
    const folder = target.split('/').slice(0, -1).join('/');
    const name = target.split('/').pop() ?? '';
    // Nunca por cima de um ficheiro que já lá está (podia ser o próprio original).
    const taken = (await dav.list(davUser, folder)).some(
      (entry) => entry.name === name,
    );
    if (taken) {
      lines.push(
        `Não gravei no Nextcloud: já existe /${target} e não escrevo por cima. Escolhe outro nome (o resultado fica em ${id}).`,
      );
      return lines.join('\n');
    }
    if (folder) await dav.ensureFolder(davUser, folder);
    await dav.upload(davUser, target, file.data);
    lines.push(`Gravado no Nextcloud em /${target}.`);
  }
  return lines.join('\n');
}

// ── A ponte dos ficheiros para o MCP do Stirling ──────────────────────────

// O nome do último ficheiro que cada um pôs no Stirling: os resultados do MCP vêm com o
// fileId como nome, e o que volta deve ter o nome do original.
const lastFileIn = new Map<string, string>();

/** O nome com que um resultado do MCP volta: o pedido, o do original ou o que veio, com a extensão certa. */
export function mcpResultName(
  received: string,
  data: Buffer,
  wanted?: string,
  original?: string,
): string {
  const name = (wanted?.trim() || original || received).replace(/[\\/]/g, '_');
  const isPdf = data.subarray(0, 5).toString('latin1') === '%PDF-';
  if (isPdf && !/\.pdf$/i.test(name)) {
    return `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}.pdf`;
  }
  return name;
}

/** Põe um ficheiro (chat, Paperless, Nextcloud ou resultado) no Stirling: o fileId para o MCP. */
export async function mcpFileIn(
  account: ConnectedAccount,
  repository: PrismaConnectedAccountRepository,
  userId: string,
  input: StirlingInput,
  chat?: StirlingChat,
): Promise<string> {
  const loaded = await loadInput(repository, userId, input, chat);
  const fileId = await clientOf(account).mcpUpload(loaded.file);
  lastFileIn.set(userId, loaded.file.name);
  return `fileId ${fileId} — ${loaded.file.name} (${size(loaded.file.data.length)}, de ${loaded.from}). Passa-o como fileId às ferramentas mcp__stirling__* (e o fileId de cada resultado à seguinte); no fim, stirling_file_out com o último.`;
}

/** Traz um resultado do MCP do Stirling (o fileId) e grava-o onde ele pediu. */
export async function mcpFileOut(
  account: ConnectedAccount,
  repository: PrismaConnectedAccountRepository,
  userId: string,
  input: { fileId: string; name?: string; save?: StirlingSave },
  chat?: StirlingChat,
): Promise<string> {
  const downloaded = await clientOf(account).mcpDownload(input.fileId.trim());
  const file = {
    ...downloaded,
    name: mcpResultName(
      downloaded.name,
      downloaded.data,
      input.name,
      lastFileIn.get(userId),
    ),
  };
  const id = keep(userId, file, `MCP ${input.fileId.trim()}`);
  const lines = [
    `Trouxe ${file.name} (${size(file.data.length)}). Guardado como ${id} durante 2 horas.`,
  ];
  if (!input.save)
    lines.push(
      'Sem save não foi para lado nenhum: usa save.chat, paperless ou nextcloud.',
    );
  return saveResult(repository, userId, file, id, input.save, chat, lines);
}

// ── Definições do servidor ────────────────────────────────────────────────

const masked = (value: unknown, key = ''): unknown => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([child, inner]) => [
        child,
        masked(inner, child),
      ]),
    );
  }
  return SECRET.test(key) && value ? '••••' : value;
};

export async function readSettings(
  account: ConnectedAccount,
  section?: string,
): Promise<string> {
  const client = clientOf(account);
  const [settings, pending] = await Promise.all([
    client.settings(section?.trim() || undefined),
    client.pendingSettings().catch(() => null),
  ]);
  const text = JSON.stringify(masked(settings), null, 2).slice(0, 14_000);
  return [
    section ? `Definições (${section}):` : 'Definições do Stirling-PDF:',
    text,
    pending && Object.keys(pending).length
      ? `À espera de reiniciar: ${JSON.stringify(masked(pending)).slice(0, 2000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function changeSettings(
  account: ConnectedAccount,
  input: { settings: Record<string, unknown>; confirm?: boolean },
): Promise<string> {
  const entries = Object.entries(input.settings ?? {});
  if (!entries.length)
    return 'Diz as definições a mudar, em notação de pontos (ex.: { "system.defaultLocale": "pt_PT" }).';
  const secret = entries.filter(([key]) => SECRET.test(key));
  if (secret.length) {
    return `Não mexo em segredos (${secret.map(([key]) => key).join(', ')}): muda-os tu no Stirling-PDF.`;
  }
  const client = clientOf(account);
  if (!input.confirm) {
    const before = await Promise.all(
      entries.map(async ([key]) => {
        const sectionName = key.split('.')[0];
        const section = await client.settings(sectionName).catch(() => null);
        const value = key
          .split('.')
          .slice(1)
          .reduce<unknown>(
            (current, part) =>
              current && typeof current === 'object'
                ? (current as Record<string, unknown>)[part]
                : undefined,
            section,
          );
        return `- ${key}: ${JSON.stringify(value)} → ${JSON.stringify(input.settings[key])}`;
      }),
    );
    return [
      'Isto muda as definições do servidor Stirling-PDF (valem depois de reiniciar):',
      ...before,
      'Confirma com ele e chama outra vez com confirm: true.',
    ].join('\n');
  }
  await client.updateSettings(input.settings);
  return `Gravado: ${entries.map(([key]) => key).join(', ')}. As mudanças valem depois de reiniciar o Stirling-PDF.`;
}
