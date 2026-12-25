import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import {
  GithubIssue,
  createGithubClient,
  labelNames,
  parseGithubRepo,
} from 'src/github/github.client';
import { renderTemplate } from '../helpers/renderTemplate';
import { githubAccount } from '../nodes/githubAccess';
import { WorkflowNode } from '../workflow.types';

/** O que o "Issue nova no GitHub" guarda: os números já vistos, por conta e repositório. */
export type GithubTriggerState = Record<string, string[]>;

/** Uma issue nova, como entra no "Quando" (as etiquetas também juntas, para as fichas). */
export interface GithubIssueItem {
  id: string;
  accountId: string;
  repo: string;
  number: number;
  title: string;
  body: string;
  url: string;
  labels: string;
  labelList: string[];
  author: string;
  createdAt: string;
}

const SEEN_KEEP = 600;
const CHECK_LIMIT = 50;
/** Numa volta, no máximo isto de issues novas (o resto fica para a seguinte). */
const MAX_NEW = 10;

/** As etiquetas do "Quando" (separadas por vírgulas): só as issues com todas. */
export const triggerLabels = (trigger: WorkflowNode) =>
  renderTemplate(trigger.config.labels, {})
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);

/** O repositório do "Quando" ("dono/nome"); sem ele, o gatilho não pode correr. */
export function triggerRepo(trigger: WorkflowNode) {
  const repo = renderTemplate(trigger.config.repo, {}).trim();
  if (!repo) {
    throw new Error(
      'Escolhe o repositório ("dono/nome") no "Quando" do GitHub.',
    );
  }
  return parseGithubRepo(repo);
}

const issueItem = (
  issue: GithubIssue,
  accountId: string,
  repo: string,
): GithubIssueItem => {
  const labelList = labelNames(issue);
  return {
    id: String(issue.number),
    accountId,
    repo,
    number: issue.number,
    title: issue.title,
    body: issue.body ?? '',
    url: issue.html_url,
    labels: labelList.join(', '),
    labelList,
    author: issue.user?.login ?? '',
    createdAt: issue.created_at,
  };
};

/**
 * Uma volta do gatilho "Issue nova no GitHub": as issues abertas do repositório (com as
 * etiquetas pedidas) que ainda não tinha visto, sem os pull requests. Na primeira volta
 * de uma conta e repositório só marca o que já lá estava quando o gatilho ficou armado
 * (armedAt: o workflow foi ligado ou guardado); as abertas depois disso contam como
 * novas, senão uma issue aberta logo a seguir a ligar perdia-se.
 * Devolve as issues novas, da mais antiga para a mais recente, e o estado a guardar.
 */
export async function pollGithubTrigger(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
  trigger: WorkflowNode,
  state: GithubTriggerState,
  armedAt?: Date,
): Promise<{ issues: GithubIssueItem[]; state: GithubTriggerState }> {
  const chosen =
    typeof trigger.config.accountId === 'string'
      ? trigger.config.accountId
      : '';
  const account = await githubAccount(accounts, userId, chosen);
  const repo = triggerRepo(trigger);
  const found = await createGithubClient(account.accessToken ?? '').issues(
    repo,
    { state: 'open', labels: triggerLabels(trigger), limit: CHECK_LIMIT },
  );
  const key = `${account.id}:${repo.toLowerCase()}`;
  const seen = new Set(state[key] ?? []);
  const firstLook = !state[key];
  const openedAfterArming = (issue: GithubIssue) =>
    !!armedAt && new Date(issue.created_at).getTime() >= armedAt.getTime();
  const fresh = found
    .filter((issue) =>
      firstLook ? openedAfterArming(issue) : !seen.has(String(issue.number)),
    )
    .reverse();
  const issues: GithubIssueItem[] = [];
  for (const issue of fresh.slice(0, MAX_NEW)) {
    issues.push(issueItem(issue, account.id, repo));
    seen.add(String(issue.number));
  }
  if (firstLook) found.forEach((issue) => seen.add(String(issue.number)));
  // Outra conta ou outro repositório (o "Quando" mudou) não fica a ocupar o estado.
  return { issues, state: { [key]: [...seen].slice(-SEEN_KEEP) } };
}

/** A issue aberta mais recente do repositório (com as etiquetas pedidas): o exemplo do "Testar passo". */
export async function latestGithubIssue(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
  trigger: WorkflowNode,
): Promise<GithubIssueItem> {
  const chosen =
    typeof trigger.config.accountId === 'string'
      ? trigger.config.accountId
      : '';
  const account = await githubAccount(accounts, userId, chosen);
  const repo = triggerRepo(trigger);
  const [issue] = await createGithubClient(account.accessToken ?? '').issues(
    repo,
    { state: 'open', labels: triggerLabels(trigger), limit: 10 },
  );
  if (!issue) {
    throw new Error(
      `Não há nenhuma issue aberta em ${repo}${triggerLabels(trigger).length ? ' com essas etiquetas' : ''} para o teste.`,
    );
  }
  return issueItem(issue, account.id, repo);
}
