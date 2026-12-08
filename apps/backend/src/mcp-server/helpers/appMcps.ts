import { PrismaService } from 'src/prisma/prisma.service';
import { ConnectionProvider } from 'src/generated/prisma/client/client';

/** Como está o MCP da app: ligado, sem a configuração dele, ou se o servidor o tiver. */
export type AppMcpState = 'on' | 'off' | 'auto';

export interface AppMcp {
  accountId: string;
  provider: ConnectionProvider;
  label: string;
  state: AppMcpState;
  /** Os agentes que o recebem (os que têm as ferramentas da app). */
  agents: string[];
}

interface AppMcpRule {
  /** As ferramentas do MyHomeLab que dão o MCP ao agente. */
  tools: (tool: string) => boolean;
  state: (account: {
    apiClientId: string | null;
    apiClientSecret: string | null;
  }) => AppMcpState;
}

const prefix = (start: string) => (tool: string) => tool.startsWith(start);

/** As apps cujo MCP vai direto aos agentes (assistant/agents/*Direct.ts). */
const APP_MCP_RULES: Partial<Record<ConnectionProvider, AppMcpRule>> = {
  [ConnectionProvider.TREK]: {
    tools: prefix('trek_'),
    state: (account) =>
      account.apiClientId && account.apiClientSecret ? 'on' : 'off',
  },
  [ConnectionProvider.OPENGYM]: {
    tools: prefix('opengym_'),
    state: (account) => (account.apiClientSecret ? 'on' : 'off'),
  },
  [ConnectionProvider.COOLIFY]: {
    tools: prefix('coolify_'),
    state: () => 'auto',
  },
  [ConnectionProvider.GITEA_MIRROR]: {
    tools: prefix('gitea_mirror_'),
    state: () => 'auto',
  },
  [ConnectionProvider.STIRLING_PDF]: {
    tools: prefix('stirling_'),
    state: () => 'auto',
  },
  [ConnectionProvider.GMAIL]: {
    tools: (tool) =>
      ['search_emails', 'read_email', 'draft_email', 'modify_email'].includes(
        tool,
      ),
    state: () => 'on',
  },
  [ConnectionProvider.GOOGLE_DRIVE]: {
    tools: prefix('drive_'),
    state: () => 'on',
  },
};

/** Os MCP das apps ligadas (só para ver: mudam-se na página de cada app). */
export async function appMcps(
  prisma: PrismaService,
  userId: string,
): Promise<AppMcp[]> {
  const providers = Object.keys(APP_MCP_RULES) as ConnectionProvider[];
  const [accounts, team] = await Promise.all([
    prisma.connectedAccount.findMany({
      where: { userId, isActive: true, provider: { in: providers } },
      select: {
        id: true,
        provider: true,
        displayName: true,
        emailAddress: true,
        baseUrl: true,
        apiClientId: true,
        apiClientSecret: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.agent.findMany({
      where: { userId, isActive: true },
      select: { name: true, tools: true },
      orderBy: { position: 'asc' },
    }),
  ]);
  return accounts.map((account) => {
    const rule = APP_MCP_RULES[account.provider]!;
    return {
      accountId: account.id,
      provider: account.provider,
      label:
        account.displayName ??
        account.emailAddress ??
        account.baseUrl?.replace(/^https?:\/\//, '') ??
        account.provider,
      state: rule.state(account),
      agents: team
        .filter((agent) => agent.tools.some(rule.tools))
        .map((agent) => agent.name),
    };
  });
}
