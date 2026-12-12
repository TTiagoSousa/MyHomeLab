import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  GOOGLE_MCP_APPS,
  grantedServers,
} from 'src/connected-account/google/googleMcp.client';
import {
  appMcpAccessToken,
  recordAppMcpTokenFailure,
} from 'src/connected-account/helpers/appMcp';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';
import { AgentTool } from '../claude-agent.client';
import { directMcpMode, isDestructiveMcpTool } from './directMcpAccess';

/**
 * As apps Google cujos MCP oficiais vão direto aos agentes: o agente recebe-os quando tem
 * alguma das ferramentas do MyHomeLab dessa app. Ficam as duas: o MCP primeiro e as do
 * MyHomeLab de reserva — a Google esconde no MCP sem aprovação o que a política dela pede
 * para aprovar, e aí estas fazem pela API.
 */
const GOOGLE_DIRECT_APPS: {
  provider: ConnectionProvider;
  replaces: string[];
}[] = [
  {
    provider: ConnectionProvider.GMAIL,
    replaces: ['search_emails', 'read_email', 'draft_email', 'modify_email'],
  },
  {
    // O Drive traz os MCP do Drive, do Sheets e do Docs (o mesmo consentimento).
    provider: ConnectionProvider.GOOGLE_DRIVE,
    replaces: [
      'drive_search',
      'drive_read',
      'drive_create',
      'drive_sheet_query',
      'drive_sheet_update',
      'drive_sheet_append',
      'drive_sheet_format',
    ],
  },
];

/** A área das Permissões de cada MCP (Assistente → Definições → Permissões). */
const AREA_OF: Record<string, string> = {
  gmail: 'email',
  drive: 'drive',
  sheets: 'drive',
  docs: 'drive',
};

/** Um MCP de uma conta ligado ao agente: a ligação, a conta e se é só para ler. */
export interface GoogleDirectAccount {
  /** O MCP (gmail, drive, sheets, docs). */
  key: string;
  server: string;
  email: string;
  readOnly: boolean;
}

/**
 * O nome da ligação de uma conta: o MCP e a parte do email antes do @, só com letras,
 * números e _ (ex.: sheets_maria_trabalho). Curto, para o nome das ferramentas
 * (mcp__<ligação>__<ferramenta>) não passar de 64; repetido → _2, _3.
 */
export function googleServerName(
  prefix: string,
  email: string | null,
  taken: Set<string>,
): string {
  const local = (email ?? '').split('@')[0].toLowerCase();
  const slug = local
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18)
    .replace(/_+$/, '');
  const base = slug ? `${prefix}_${slug}` : prefix;
  let name = base;
  for (let index = 2; taken.has(name); index++) name = `${base}_${index}`;
  taken.add(name);
  return name;
}

/**
 * Os MCP oficiais da Google ligados diretamente ao agente: um por MCP e por conta (o
 * Gmail; o Drive, o Sheets e o Docs de cada conta Drive), só nas contas em que ele ligou o
 * MCP (as outras ficam só pela API) e a que o agente chega (acesso ≠ nenhum), e só os MCP
 * que o consentimento dessa conta deixa e que não falharam na última verificação. Cada um
 * com o seu nome (mcp__sheets_<conta>__…), para nunca misturar contas. As ferramentas vão
 * por nome (readTools e writeTools), nunca com *: enviar, reencaminhar, responder, lixo e
 * apagar nunca passam pelo MCP. Só ler quando o acesso dele a essa conta é de leitura, a
 * escrita da área está desligada nas Permissões ou num disparo; sem leitura na área, o MCP
 * não liga. Null quando nenhum serve.
 */
export async function googleMcpDirect(
  agentTools: string[],
  context: AgentContext,
  agentKey: string,
): Promise<(DirectMcp & { accounts: GoogleDirectAccount[] }) | null> {
  const apps = GOOGLE_DIRECT_APPS.filter((app) =>
    app.replaces.some((tool) => agentTools.includes(tool)),
  );
  if (!apps.length) return null;
  const access = await context.appAccess();
  const levelOf = (id: string) =>
    access.find((entry) => entry.type === 'APP' && entry.id === id)?.levels[
      agentKey
    ] ?? AppAccessLevel.WRITE;
  const userSpeaking = userWroteThisTurn(context.source);
  const all = await context.connectedAccountRepository.findAllActiveByUser(
    context.userId,
  );
  const candidates = all.filter(
    (account) =>
      apps.some((app) => app.provider === account.provider) &&
      levelOf(account.id) !== AppAccessLevel.NONE,
  );
  const connected = await Promise.all(
    candidates.map(async (account) => {
      const mcp = await context.connectedAccountRepository.findMcp(account.id);
      if (!mcp) return null;
      const mcpApp = GOOGLE_MCP_APPS[account.provider];
      const usable = mcpApp
        ? grantedServers(mcpApp, mcp.scopes).filter(
            (server) => !mcp.failedServers.includes(server.key),
          )
        : [];
      if (!usable.length) return null;
      try {
        return {
          account,
          usable,
          token: await appMcpAccessToken(mcp.refreshToken),
        };
      } catch (error) {
        // Não desaparece em silêncio: o erro fica na conta (a página mostra-o).
        if (mcpApp) {
          await recordAppMcpTokenFailure(
            context.connectedAccountRepository,
            mcpApp,
            mcp,
            error,
          ).catch(() => undefined);
        }
        return null;
      }
    }),
  );
  const taken = new Set<string>();
  const servers: Record<string, unknown> = {};
  const allowedTools: string[] = [];
  const accounts: GoogleDirectAccount[] = [];
  for (const entry of connected) {
    if (!entry) continue;
    const { account, usable, token } = entry;
    for (const mcp of usable) {
      const mode = directMcpMode(
        AREA_OF[mcp.key] ?? mcp.key,
        context.deniedPermissions,
        levelOf(account.id),
        userSpeaking,
      );
      if (mode === 'none') continue;
      const writes = mode === 'write' ? mcp.writeTools : [];
      const names = [...mcp.readTools, ...writes].filter(
        (tool) => !isDestructiveMcpTool(tool),
      );
      if (!names.length) continue;
      const readOnly = !writes.length;
      const server = googleServerName(mcp.key, account.emailAddress, taken);
      servers[server] = {
        type: 'http',
        url: mcp.url,
        headers: { Authorization: `Bearer ${token}` },
      };
      allowedTools.push(...names.map((tool) => `mcp__${server}__${tool}`));
      accounts.push({
        key: mcp.key,
        server,
        email: account.emailAddress ?? mcp.name,
        readOnly,
      });
    }
  }
  return accounts.length ? { servers, allowedTools, accounts } : null;
}

const accountLines = (accounts: GoogleDirectAccount[], example: string) =>
  accounts
    .map(
      (account) =>
        `- ${account.email}: mcp__${account.server}__<nome> (ex.: mcp__${account.server}__${example})${account.readOnly ? ' — só ler' : ''}`,
    )
    .join('\n');

const ONE_PER_ACCOUNT =
  'uma ligação por conta — usa a da conta certa e nunca mistures contas:';

/** O que o prompt diz de cada MCP: o exemplo e as regras. */
const MCP_PROMPTS: {
  key: string;
  title: string;
  example: string;
  rules: string;
}[] = [
  {
    key: 'gmail',
    title: 'O Gmail',
    example: 'search_threads',
    rules:
      'Usa-as primeiro para pesquisar (a pesquisa do Gmail — from:, subject:, has:attachment, newer_than:7d), ler conversas, rascunhos e etiquetas (e, sem "só ler", pôr ou tirar etiquetas). Se esconderem resultados (política de proteção de dados, pede aprovação) ou falharem, usa as do MyHomeLab: search_emails, read_email, draft_email, modify_email. As contas sem MCP ligado só estão nessas. Escrever rascunhos, enviar, responder, reencaminhar, lixo e apagar não estão no MCP: para escrever e enviar (ou responder, ou reencaminhar) usa draft_email, que põe o cartão de enviar no chat; para o lixo trash_email, para anexos read_email_attachment; as regras são as *_email_rule.',
  },
  {
    key: 'drive',
    title: 'O Google Drive (ficheiros)',
    example: 'search_files',
    rules:
      'Usa-as primeiro para procurar e ler ficheiros (search_files, read_file_content). Só leem: criar ficheiros e pastas é com as do MyHomeLab (drive_create, drive_create_folder), que só mexem no que está ligado a um projeto. Se esconderem resultados ou falharem, usa as do MyHomeLab: drive_search, drive_read. As contas sem MCP ligado só estão nessas; as ligações aos projetos (drive_links) são sempre as do MyHomeLab.',
  },
  {
    key: 'sheets',
    title: 'O Google Sheets (o conteúdo das folhas)',
    example: 'get_values',
    rules:
      'Para ler uma folha usa estas primeiro: get_spreadsheet (separadores, tabelas, formatos) e get_values. Só leem: mudar dados, formatos ou separadores é com as do MyHomeLab (drive_sheet_update, drive_sheet_append, drive_sheet_format, drive_sheet_add_tab), que só mexem nas folhas ligadas a um projeto; antes de apagar dados, pergunta. Se falharem, drive_sheet_query para ler.',
  },
  {
    key: 'docs',
    title: 'O Google Docs (o conteúdo dos documentos)',
    example: 'read_doc',
    rules:
      'read_doc lê o documento (em JSON, com a estrutura). Só lê: o MCP do Docs não muda documentos aqui. Se falhar, drive_read para ler.',
  },
];

/** O parágrafo do prompt com os MCP ligados (uma ligação por MCP e por conta). */
export function googleMcpPrompt(accounts: GoogleDirectAccount[]): string {
  return MCP_PROMPTS.filter((mcp) =>
    accounts.some((account) => account.key === mcp.key),
  )
    .map(
      (mcp) =>
        `${mcp.title}: as ferramentas oficiais da Google estão ligadas diretamente, ${ONE_PER_ACCOUNT}
${accountLines(
  accounts.filter((account) => account.key === mcp.key),
  mcp.example,
)}
${mcp.rules}`,
    )
    .concat(MCP_ALWAYS)
    .join('\n\n');
}

/** A regra que vale para todos: o MCP sempre; a API só com o porquê. */
const MCP_ALWAYS =
  'Nas contas com o MCP ligado usa SEMPRE o MCP para o que ele faz. As ferramentas do MyHomeLab que fazem o mesmo (ler: search_emails, read_email, drive_search, drive_read; e, nas ligações sem "só ler", modify_email) recusam essas contas: só correm com mcpError = o erro que o MCP deu, ou porque é que o MCP não serve para aquilo. Para mudar onde o MCP só lê, e nas contas sem MCP, usa as do MyHomeLab normalmente.';

/**
 * As ferramentas do MyHomeLab que o MCP oficial faz: com o MCP dessa conta ligado, só
 * servem se o MCP falhar ou não servir (mcpError). O MCP é sempre o primeiro.
 */
const MCP_FIRST: Record<string, { key: string; use: string; write?: boolean }> =
  {
    search_emails: { key: 'gmail', use: 'search_threads' },
    read_email: { key: 'gmail', use: 'get_thread ou get_message' },
    modify_email: {
      key: 'gmail',
      use: 'as ferramentas de etiquetas',
      write: true,
    },
    drive_search: { key: 'drive', use: 'search_files' },
    drive_read: {
      key: 'drive',
      use: 'read_file_content (numa folha, get_values do Sheets; num documento, read_doc do Docs)',
    },
    drive_create: { key: 'drive', use: 'create_file', write: true },
    drive_sheet_update: { key: 'sheets', use: 'update_values', write: true },
    drive_sheet_append: { key: 'sheets', use: 'append_values', write: true },
    drive_sheet_format: {
      key: 'sheets',
      use: 'update_spreadsheet',
      write: true,
    },
    drive_sheet_add_tab: {
      key: 'sheets',
      use: 'update_spreadsheet (addSheet)',
      write: true,
    },
  };

const MCP_ERROR = {
  type: 'string' as const,
  description:
    'Só quando esta conta tem o MCP oficial ligado: o erro que o MCP deu, ou porque é que o MCP não serve para isto. Sem ele, a ferramenta recusa e diz qual a do MCP.',
};

/**
 * MCP sempre: as ferramentas do MyHomeLab que repetem um MCP ligado recusam essa conta e
 * dizem qual a ferramenta do MCP; só correm com mcpError (o MCP falhou ou não serve).
 * As de escrita só contam com os MCP que podem escrever (sem "só ler"). As contas sem MCP
 * ligado ficam como estavam. Sem accountEmail e com alguma conta com MCP, recusa também
 * (a ferramenta escolhia a conta sozinha).
 */
export function mcpFirstTools(
  tools: AgentTool[],
  accounts: GoogleDirectAccount[],
): AgentTool[] {
  return tools.map((tool) => {
    const rule = MCP_FIRST[tool.name];
    const covered = rule
      ? accounts.filter(
          (account) =>
            account.key === rule.key && (!rule.write || !account.readOnly),
        )
      : [];
    if (!rule || !covered.length) return tool;
    const schema = tool.inputSchema as {
      properties?: Record<string, unknown>;
    };
    return {
      ...tool,
      inputSchema: {
        ...tool.inputSchema,
        properties: { ...(schema.properties ?? {}), mcpError: MCP_ERROR },
      },
      handler: async (input: unknown) => {
        const fields = (input ?? {}) as {
          accountEmail?: string;
          mcpError?: string;
        };
        if (fields.mcpError?.trim()) {
          const { mcpError: _reason, ...rest } = fields;
          return tool.handler(rest);
        }
        const wanted = fields.accountEmail?.trim().toLowerCase();
        const match = wanted
          ? covered.filter((account) => account.email.toLowerCase() === wanted)
          : covered;
        if (!match.length) return tool.handler(input);
        return `Esta conta tem o MCP oficial ligado: usa ${match.map((account) => `mcp__${account.server}__`).join(' ou ')} + ${rule.use}. Esta ferramenta (${tool.name}) só serve se o MCP falhar ou não servir para isto: aí chama-a outra vez com mcpError = o erro do MCP ou o porquê.`;
      },
    };
  });
}

/** O nome de uma chamada a um MCP da Google nas ações da conversa (ou null). */
export function googleMcpAction(
  toolName: string,
  accounts: GoogleDirectAccount[],
): string | null {
  const account = accounts.find((entry) =>
    toolName.startsWith(`mcp__${entry.server}__`),
  );
  if (!account) return null;
  const app = MCP_PROMPTS.find((mcp) => mcp.key === account.key)?.title.replace(
    / \(.*\)$/,
    '',
  );
  return `no ${(app ?? account.key).replace(/^O /, '')} (${account.email}): ${toolName.slice(`mcp__${account.server}__`.length)}`;
}
