import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { refreshGoogleCloudAccount } from 'src/connected-account/helpers/refreshGoogleCloudAccount';

const fold = (text: string) => text.trim().toLowerCase();

const yesNo = (value: boolean | null) =>
  value === null ? 'não se sabe' : value ? 'sim' : 'não';

const label = (account: ConnectedAccount) =>
  `${account.displayName ?? 'Google Cloud'} (${account.username ?? '?'})`;

/** A conta a usar: a única, ou a que bate com o nome ou o projeto. */
export async function googleCloudTarget(
  context: AgentContext,
  wanted?: string,
): Promise<ConnectedAccount | string> {
  const accounts = (
    await context.connectedAccountRepository.findAllByUser(
      context.userId,
      ConnectionProvider.GOOGLE_CLOUD,
    )
  ).filter((account) => account.isActive && account.accessToken);
  if (!accounts.length) {
    return 'Não há nenhum Google Cloud ligado. Liga-o em Apps ligadas → Google Cloud.';
  }
  const matches = wanted?.trim()
    ? accounts.filter((account) => fold(label(account)).includes(fold(wanted)))
    : accounts;
  if (matches.length !== 1) {
    return `Diz qual o Google Cloud: ${accounts.map(label).join(', ')}.`;
  }
  return matches[0];
}

/**
 * O Google Cloud pelo MyHomeLab: só o resumo (o projeto e os MCP da Google ligados). O
 * trabalho em si (gcloud, Cloud Run, VMs, registos, métricas…) é pelos MCP oficiais da
 * Google, que vão diretos ao agente no Claude Code.
 */
export function buildGoogleCloudTools(context: AgentContext): AgentTool[] {
  return [
    {
      name: 'gcloud_overview',
      description:
        'O Google Cloud ligado agora: a conta de serviço, o alcance (a conta toda ou um projeto), se pode apagar, os projetos a que chega, o que consegue fazer (ativar APIs, IAM, apagar e criar projetos, faturação) e, de cada MCP oficial da Google (gcloud, Cloud Run, Compute Engine, Logging, Monitoring…), se está ligado, quantas ferramentas tem e porque é que não responde. Só lê. O trabalho no Google Cloud faz-se pelos MCP da Google (mcp__gcp_*), que só existem no Claude Code.',
      inputSchema: {
        type: 'object',
        properties: {
          account: {
            type: 'string',
            description:
              'O Google Cloud (nome ou ID do projeto). Omite quando só há um.',
          },
        },
      },
      handler: async (input: { account?: string }) => {
        const account = await googleCloudTarget(context, input.account);
        if (typeof account === 'string') return account;
        try {
          const status = await refreshGoogleCloudAccount(
            account.id,
            context.userId,
            context.connectedAccountRepository,
          );
          const project = status.project;
          const on = status.servers.filter((server) => server.enabled);
          return [
            `${account.displayName ?? 'Google Cloud'}: projeto ${project.projectId}${project.displayName ? ` (${project.displayName})` : ''}${project.state ? `, ${project.state}` : ''}; conta de serviço ${status.serviceAccount}.`,
            project.error ? `O projeto não abriu: ${project.error}` : '',
            status.scope === 'account'
              ? `Alcance: a conta toda (o projeto acima é o de omissão).`
              : `Alcance: só o projeto ${project.projectId}; não trabalhes noutros.`,
            `Pode apagar: ${status.allowDelete ? 'sim (só com ele a falar e depois de confirmar)' : 'não'}.`,
            status.projects
              ? `Projetos (${status.projects.length}): ${status.projects.map((item) => `${item.projectId}${item.state && item.state !== 'ACTIVE' ? ` (${item.state})` : ''}`).join(', ')}`
              : status.projectsError
                ? `Os projetos não vieram: ${status.projectsError}`
                : '',
            `No projeto de omissão: ver ${yesNo(status.permissions.view)}, ativar APIs ${yesNo(status.permissions.enableApis)}, mudar o IAM ${yesNo(status.permissions.manageIam)}, apagar o projeto ${yesNo(status.permissions.deleteProject)}. Criar projetos: ${status.permissions.createProjects === null ? 'não se sabe (sem organização ou sem acesso a ela)' : yesNo(status.permissions.createProjects)}. Faturação: ${yesNo(status.permissions.billing)}.`,
            on.length
              ? `MCP da Google ligados:\n${on
                  .map((server) =>
                    server.error
                      ? `- ${server.name}: não responde — ${server.error} (a API ${server.service} tem de estar ativa e a conta precisa do papel MCP Tool User)`
                      : `- ${server.name}: ${server.tools} ferramentas (${server.readTools} só leem)`,
                  )
                  .join('\n')}`
              : 'Nenhum MCP da Google ligado (Apps ligadas → Google Cloud).',
          ]
            .filter(Boolean)
            .join('\n');
        } catch (error) {
          return `Falhou: ${error instanceof Error ? error.message : String(error)}`;
        }
      },
    },
  ];
}
