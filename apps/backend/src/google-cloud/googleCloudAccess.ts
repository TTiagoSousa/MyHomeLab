import { googleCloudHeaders, TIMEOUT_MS } from './googleCloud.client';

const RESOURCE_MANAGER = 'https://cloudresourcemanager.googleapis.com/v3';

/** Um projeto a que a conta de serviço tem acesso. */
export interface GoogleCloudProjectInfo {
  projectId: string;
  displayName: string | null;
  state: string | null;
}

/** O que a conta de serviço consegue fazer (null: não deu para saber). */
export interface GoogleCloudPermissions {
  view: boolean | null;
  enableApis: boolean | null;
  manageIam: boolean | null;
  deleteProject: boolean | null;
  /** Criar projetos na organização ou pasta do projeto; null também quando não há organização. */
  createProjects: boolean | null;
  /** Há uma conta de faturação aberta que a conta de serviço pode usar. */
  billing: boolean | null;
}

async function googleJson<T>(
  url: string,
  token: string,
  quotaProject: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...googleCloudHeaders(token, quotaProject),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await response.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(
      `A Google respondeu ${response.status}${json.error?.message ? `: ${json.error.message}` : ''}`,
    );
  }
  return json;
}

/**
 * Os projetos que a conta de serviço vê (Resource Manager projects:search, até 500), por
 * ordem do ID. Só aparecem os que têm resourcemanager.projects.get para ela.
 */
export async function googleCloudProjects(
  token: string,
  quotaProject: string,
): Promise<GoogleCloudProjectInfo[]> {
  const projects: GoogleCloudProjectInfo[] = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const body = await googleJson<{
      projects?: { projectId?: string; displayName?: string; state?: string }[];
      nextPageToken?: string;
    }>(
      `${RESOURCE_MANAGER}/projects:search?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      token,
      quotaProject,
    );
    for (const project of body.projects ?? []) {
      if (!project.projectId) continue;
      projects.push({
        projectId: project.projectId,
        displayName: project.displayName ?? null,
        state: project.state ?? null,
      });
    }
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return projects.sort((a, b) => a.projectId.localeCompare(b.projectId));
}

/** As permissões que a conta tem num recurso (projects/…, organizations/…, folders/…). */
async function grantedPermissions(
  token: string,
  quotaProject: string,
  resource: string,
  permissions: string[],
): Promise<Set<string> | null> {
  try {
    const body = await googleJson<{ permissions?: string[] }>(
      `${RESOURCE_MANAGER}/${resource}:testIamPermissions`,
      token,
      quotaProject,
      { permissions },
    );
    return new Set(body.permissions ?? []);
  } catch {
    return null;
  }
}

/** Se há alguma conta de faturação aberta que ela pode usar (precisa da API cloudbilling). */
async function hasBillingAccount(
  token: string,
  quotaProject: string,
): Promise<boolean | null> {
  try {
    const body = await googleJson<{ billingAccounts?: { open?: boolean }[] }>(
      'https://cloudbilling.googleapis.com/v1/billingAccounts?pageSize=20',
      token,
      quotaProject,
    );
    return (body.billingAccounts ?? []).some((account) => account.open);
  } catch {
    return null;
  }
}

/**
 * O que a conta de serviço pode no projeto (ver, ativar APIs, mudar o IAM, apagar o
 * projeto), se pode criar projetos onde ele está (organização ou pasta) e se tem faturação.
 * Só pergunta à Google (testIamPermissions), não muda nada.
 */
export async function googleCloudPermissions(
  token: string,
  projectId: string,
  parent: string | null,
): Promise<GoogleCloudPermissions> {
  const wanted = [
    'resourcemanager.projects.get',
    'serviceusage.services.enable',
    'resourcemanager.projects.setIamPolicy',
    'resourcemanager.projects.delete',
  ];
  const [project, create, billing] = await Promise.all([
    grantedPermissions(token, projectId, `projects/${projectId}`, wanted),
    parent
      ? grantedPermissions(token, projectId, parent, [
          'resourcemanager.projects.create',
        ])
      : Promise.resolve(null),
    hasBillingAccount(token, projectId),
  ]);
  const has = (permission: string) =>
    project ? project.has(permission) : null;
  return {
    view: has(wanted[0]),
    enableApis: has(wanted[1]),
    manageIam: has(wanted[2]),
    deleteProject: has(wanted[3]),
    createProjects: create
      ? create.has('resourcemanager.projects.create')
      : null,
    billing,
  };
}
