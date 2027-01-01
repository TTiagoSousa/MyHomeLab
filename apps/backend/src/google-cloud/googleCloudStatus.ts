import { ConnectedAccount } from 'src/generated/prisma/client/client';
import {
  GOOGLE_CLOUD_MCPS,
  googleCloudMcpTools,
  googleCloudProject,
  googleCloudToken,
  parseServiceAccount,
  ServiceAccountKey,
} from './googleCloud.client';
import {
  googleCloudPermissions,
  googleCloudProjects,
  GoogleCloudProjectInfo,
} from './googleCloudAccess';

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A chave e o projeto de uma conta ligada (o projeto escolhido, ou o da chave). */
export function googleCloudCredentials(account: ConnectedAccount): {
  key: ServiceAccountKey;
  projectId: string;
} {
  const key = parseServiceAccount(account.accessToken ?? '');
  return { key, projectId: account.username || key.project_id };
}

/**
 * O Google Cloud visto agora (só lê): a conta de serviço, o alcance (a conta toda ou um
 * projeto), o projeto de omissão, os projetos a que chega (na conta toda, todos os que vê;
 * num projeto, só esse), o que consegue fazer (testIamPermissions) e, de cada MCP do
 * catálogo, se está ligado e, nos ligados, quantas ferramentas mostra (e quantas só leem)
 * ou porque é que não responde (a API desligada no projeto, falta o papel MCP Tool User).
 */
export async function readGoogleCloudStatus(account: ConnectedAccount) {
  const { key, projectId } = googleCloudCredentials(account);
  const token = await googleCloudToken(key);
  const [project, servers] = await Promise.all([
    googleCloudProject(token, projectId).then(
      (found) => ({ ...found, error: null as string | null }),
      (error: unknown) => ({
        projectId,
        displayName: null,
        state: null,
        parent: null as string | null,
        error: message(error),
      }),
    ),
    Promise.all(
      GOOGLE_CLOUD_MCPS.map(async (mcp) => {
        const base = {
          key: mcp.key,
          name: mcp.name,
          url: mcp.url,
          service: mcp.service,
          enabled: account.scopes.includes(mcp.key),
        };
        if (!base.enabled)
          return { ...base, tools: null, readTools: null, error: null };
        try {
          const tools = await googleCloudMcpTools(mcp, token, projectId);
          return {
            ...base,
            tools: tools.length,
            readTools: tools.filter((tool) => tool.readOnly).length,
            error: null,
          };
        } catch (error) {
          return {
            ...base,
            tools: null,
            readTools: null,
            error: message(error),
          };
        }
      }),
    ),
  ]);
  let projects: GoogleCloudProjectInfo[] | null = null;
  let projectsError: string | null = null;
  if (account.accountWide) {
    try {
      projects = await googleCloudProjects(token, projectId);
    } catch (error) {
      projectsError = message(error);
    }
  } else if (!project.error) {
    projects = [
      {
        projectId: project.projectId,
        displayName: project.displayName,
        state: project.state,
      },
    ];
  }
  const permissions = await googleCloudPermissions(
    token,
    projectId,
    project.parent,
  );
  return {
    serviceAccount: key.client_email,
    scope: account.accountWide ? ('account' as const) : ('project' as const),
    allowDelete: account.allowDelete,
    project,
    projects,
    projectsError,
    permissions,
    servers,
    checkedAt: new Date().toISOString(),
  };
}
