import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  GOOGLE_MCP_APPS,
  grantedServers,
} from 'src/connected-account/google/googleMcp.client';
import { appMcpAccessToken } from 'src/connected-account/helpers/appMcp';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';
import { AgentTool } from '../claude-agent.client';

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
 * com o seu nome (mcp__sheets_<conta>__…), para nunca misturar contas. Só ler quando o
 * acesso dele a essa conta é de leitura ou num disparo. Null quando nenhum serve.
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
      } catch {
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
    const readOnly =
      levelOf(account.id) === AppAccessLevel.READ || !userSpeaking;
    for (const mcp of usable) {
      const server = googleServerName(mcp.key, account.emailAddress, taken);
      servers[server] = {
        type: 'http',
        url: mcp.url,
        headers: { Authorization: `Bearer ${token}` },
      };
      allowedTools.push(
        ...(readOnly
          ? mcp.readTools.map((tool) => `mcp__${server}__${tool}`)
          : [`mcp__${server}__*`]),
      );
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
      'Usa-as primeiro para pesquisar (a pesquisa do Gmail — from:, subject:, has:attachment, newer_than:7d), ler conversas, rascunhos e etiquetas. Se esconderem resultados (política de proteção de dados, pede aprovação) ou falharem, usa as do MyHomeLab: search_emails, read_email, draft_email, modify_email. As contas sem MCP ligado só estão nessas. Para enviar usa send_email_draft (com o sim dele), para o lixo trash_email, para anexos read_email_attachment; as regras são as *_email_rule.',
  },
  {
    key: 'drive',
    title: 'O Google Drive (ficheiros)',
    example: 'search_files',
    rules:
      'Usa-as primeiro para procurar e ler ficheiros (search_files, read_file_content) e para criar ou copiar ficheiros (create_file, copy_file). Se esconderem resultados ou falharem, usa as do MyHomeLab: drive_search, drive_read. As contas sem MCP ligado só estão nessas; as pastas (drive_create_folder) e as ligações aos projetos (drive_links) são sempre as do MyHomeLab.',
  },
  {
    key: 'sheets',
    title: 'O Google Sheets (o conteúdo das folhas)',
    example: 'update_spreadsheet',
    rules:
      'Para trabalhar dentro de uma folha usa estas primeiro: get_spreadsheet (separadores, tabelas, formatos) e get_values para ler; update_values, append_values, batch_clear_values e update_formulas para os dados; update_spreadsheet aceita qualquer pedido do spreadsheets.batchUpdate da API do Sheets (addTable com o nome de todas as colunas, setDataValidation, repeatCell, updateDimensionProperties para larguras exatas, addBanding, addConditionalFormatRule, updateSheetProperties, deleteSheet para apagar separadores, mergeCells, addChart…); copy_sheet_to_another_spreadsheet copia um separador para outra folha com tudo (é a forma de reaproveitar um modelo feito à mão). Uma tabela do Sheets já traz filtro e cores alternadas: não lhe ponhas outro filtro nem bordas. A cor dos chips dos menus não existe na API (só no Sheets, à mão). Só mexes nas folhas ligadas a um projeto ou que ele te indicou; antes de apagar um separador ou dados, pergunta. Se falharem, as do MyHomeLab: drive_sheet_query, drive_sheet_update, drive_sheet_append, drive_sheet_format.',
  },
  {
    key: 'docs',
    title: 'O Google Docs (o conteúdo dos documentos)',
    example: 'read_doc',
    rules:
      'read_doc lê o documento (em JSON, com a estrutura); update_doc aceita qualquer pedido do documents.batchUpdate da API do Docs (insertText, updateTextStyle, updateParagraphStyle, insertTable, createParagraphBullets, replaceAllText, deleteContentRange…). Só mexes nos documentos ligados a um projeto ou que ele te indicou; antes de apagar conteúdo, pergunta. Se falharem, drive_read para ler.',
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
  'Nas contas com o MCP ligado usa SEMPRE o MCP. As ferramentas do MyHomeLab que fazem o mesmo (search_emails, read_email, draft_email, modify_email, drive_search, drive_read, drive_create, drive_sheet_update, drive_sheet_append, drive_sheet_format, drive_sheet_add_tab) recusam essas contas: só correm com mcpError = o erro que o MCP deu, ou porque é que o MCP não serve para aquilo. Nas contas sem MCP, usa-as normalmente.';

/**
 * As ferramentas do MyHomeLab que o MCP oficial faz: com o MCP dessa conta ligado, só
 * servem se o MCP falhar ou não servir (mcpError). O MCP é sempre o primeiro.
 */
const MCP_FIRST: Record<string, { key: string; use: string }> = {
  search_emails: { key: 'gmail', use: 'search_threads' },
  read_email: { key: 'gmail', use: 'get_thread ou get_message' },
  draft_email: { key: 'gmail', use: 'as ferramentas de rascunho' },
  modify_email: { key: 'gmail', use: 'as ferramentas de etiquetas' },
  drive_search: { key: 'drive', use: 'search_files' },
  drive_read: {
    key: 'drive',
    use: 'read_file_content (numa folha, get_values do Sheets; num documento, read_doc do Docs)',
  },
  drive_create: { key: 'drive', use: 'create_file' },
  drive_sheet_update: { key: 'sheets', use: 'update_values' },
  drive_sheet_append: { key: 'sheets', use: 'append_values' },
  drive_sheet_format: { key: 'sheets', use: 'update_spreadsheet' },
  drive_sheet_add_tab: { key: 'sheets', use: 'update_spreadsheet (addSheet)' },
};

const MCP_ERROR = {
  type: 'string' as const,
  description:
    'Só quando esta conta tem o MCP oficial ligado: o erro que o MCP deu, ou porque é que o MCP não serve para isto. Sem ele, a ferramenta recusa e diz qual a do MCP.',
};

/**
 * MCP sempre: as ferramentas do MyHomeLab que repetem um MCP ligado recusam essa conta e
 * dizem qual a ferramenta do MCP; só correm com mcpError (o MCP falhou ou não serve).
 * As contas sem MCP ligado ficam como estavam. Sem accountEmail e com alguma conta com
 * MCP, recusa também (a ferramenta escolhia a conta sozinha).
 */
export function mcpFirstTools(
  tools: AgentTool[],
  accounts: GoogleDirectAccount[],
): AgentTool[] {
  return tools.map((tool) => {
    const rule = MCP_FIRST[tool.name];
    const covered = rule
      ? accounts.filter((account) => account.key === rule.key)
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
