import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  GOOGLE_CLOUD_MCPS,
  googleCloudHeaders,
  googleCloudMcpTools,
  googleCloudToken,
} from 'src/google-cloud/googleCloud.client';
import { googleCloudCredentials } from 'src/google-cloud/googleCloudStatus';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';
import { directAllowedTools, directMcpMode } from './directMcpAccess';

/** Um MCP do Google Cloud ligado ao agente nesta corrida. */
export interface GoogleCloudDirectServer {
  server: string;
  name: string;
  project: string;
  readOnly: boolean;
  /** A conta toda (qualquer projeto a que a conta chega) ou só o projeto. */
  accountWide: boolean;
  /** Nesta volta pode apagar (a conta deixa, ele está a falar e pode escrever). */
  canDelete: boolean;
}

/**
 * Os MCP oficiais do Google Cloud ligados diretamente ao agente que tem o gcloud_overview
 * (só no Claude Code): um por MCP ligado na conta (mcp__gcp_<mcp>__<ferramenta>; com mais
 * de uma conta, _2, _3), com o token da conta de serviço e o projeto no x-goog-user-project.
 * O que pode é o que a conta de serviço pode no IAM. Só as que o servidor diz que leem, a
 * não ser que ele esteja a falar, o acesso dele à app seja de escrita e a área googleCloud
 * deixe escrever; as de apagar só quando a conta tem "Pode apagar" (e no modo de escrita).
 * Os MCP que não respondem ficam de fora.
 */
export async function googleCloudDirect(
  agentTools: string[],
  context: AgentContext,
  agentKey: string,
): Promise<(DirectMcp & { entries: GoogleCloudDirectServer[] }) | null> {
  if (!agentTools.includes('gcloud_overview')) return null;
  const accounts = (
    await context.connectedAccountRepository.findAllByUser(
      context.userId,
      ConnectionProvider.GOOGLE_CLOUD,
    )
  ).filter((account) => account.isActive && account.accessToken);
  if (!accounts.length) return null;
  const access = await context.appAccess();
  const speaking = userWroteThisTurn(context.source);
  const servers: Record<string, unknown> = {};
  const allowedTools: string[] = [];
  const entries: GoogleCloudDirectServer[] = [];
  const taken = new Set<string>();
  for (const account of accounts) {
    const level =
      access.find((entry) => entry.type === 'APP' && entry.id === account.id)
        ?.levels[agentKey] ?? AppAccessLevel.WRITE;
    const mode = directMcpMode(
      'googleCloud',
      context.deniedPermissions,
      level,
      speaking,
    );
    if (mode === 'none') continue;
    let credentials: ReturnType<typeof googleCloudCredentials>;
    let token: string;
    try {
      credentials = googleCloudCredentials(account);
      token = await googleCloudToken(credentials.key);
    } catch {
      continue;
    }
    const mcps = GOOGLE_CLOUD_MCPS.filter((mcp) =>
      account.scopes.includes(mcp.key),
    );
    const listed = await Promise.all(
      mcps.map((mcp) =>
        googleCloudMcpTools(mcp, token, credentials.projectId).then(
          (tools) => ({ mcp, tools }),
          () => null,
        ),
      ),
    );
    for (const entry of listed) {
      if (!entry) continue;
      let server = `gcp_${entry.mcp.key}`;
      for (let index = 2; taken.has(server); index++)
        server = `gcp_${entry.mcp.key}_${index}`;
      const names = directAllowedTools(
        server,
        entry.tools,
        mode,
        (tool) => tool.readOnly,
        undefined,
        account.allowDelete,
      );
      if (!names.length) continue;
      taken.add(server);
      servers[server] = {
        type: 'http',
        url: entry.mcp.url,
        headers: googleCloudHeaders(token, credentials.projectId),
      };
      allowedTools.push(...names);
      entries.push({
        server,
        name: entry.mcp.name,
        project: credentials.projectId,
        readOnly: mode === 'read',
        accountWide: account.accountWide,
        canDelete: mode === 'write' && account.allowDelete,
      });
    }
  }
  return entries.length ? { servers, allowedTools, entries } : null;
}

/** O alcance de uma entrada, para o prompt. */
const reach = (entry: GoogleCloudDirectServer) =>
  entry.accountWide
    ? `a conta toda (projeto de omissão ${entry.project}; noutros projetos passa o projeto no pedido)`
    : `só o projeto ${entry.project}`;

/** O parágrafo do prompt com os MCP do Google Cloud ligados. */
export function googleCloudPrompt(entries: GoogleCloudDirectServer[]): string {
  const canDelete = entries.some((entry) => entry.canDelete);
  const onlyProject = entries.some((entry) => !entry.accountWide);
  return `O Google Cloud: os MCP oficiais da Google estão ligados diretamente (o que podes é o que a conta de serviço pode no IAM):
${entries.map((entry) => `- ${entry.name}, ${reach(entry)}: mcp__${entry.server}__<nome>${entry.readOnly ? ' — só as que leem' : ''}${entry.canDelete ? ' — pode apagar' : ''}`).join('\n')}
Usa-os para ver e fazer o que ele pede no Google Cloud (o gcloud_overview só dá o resumo e a lista dos projetos). Antes de criar, mudar, parar ou escalar recursos, ativar APIs ou criar projetos, diz o que vais fazer e o custo que pode ter, e só avança quando ele pedir claramente. Nunca mudes permissões do IAM nem a faturação sem ele o dizer com todas as letras.${onlyProject ? ' Numa ligação "só o projeto", nunca trabalhes noutro projeto, nem com --project.' : ''}
${canDelete ? 'Apagar (recursos, APIs, projetos): só nas ligações marcadas "pode apagar" e só quando ele pedir; antes diz exatamente o que vais apagar (nomes e projeto) e espera que ele confirme nesta conversa. Os projetos apagados ficam recuperáveis 30 dias; os recursos, quase sempre, não.' : 'Nunca apagues nada (recursos, projetos, gcloud … delete incluído): esta ligação não deixa. Se ele pedir, diz-lhe para ligar "Pode apagar" em Apps ligadas → Google Cloud.'}`;
}

/** O nome de uma chamada a um destes MCP nas ações da conversa (ou null). */
export function googleCloudAction(
  toolName: string,
  entries: GoogleCloudDirectServer[],
): string | null {
  const entry = entries.find((item) =>
    toolName.startsWith(`mcp__${item.server}__`),
  );
  return entry
    ? `no Google Cloud (${entry.name}): ${toolName.slice(`mcp__${entry.server}__`.length)}`
    : null;
}
