import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  GithubClient,
  GithubIssue,
  GithubIssueState,
  createGithubClient,
  labelNames,
} from 'src/github/github.client';
import { lisbonStamp } from 'src/utils/lisbonTime';

const fold = (text: string) => text.trim().toLowerCase();

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '?');

const ACCOUNT = {
  type: 'string' as const,
  description: 'A conta GitHub (nome ou login). Omite quando só há uma.',
};

const REPO = {
  type: 'string' as const,
  description: 'O repositório, "dono/nome" (ex.: octocat/hello-world).',
};

const NUMBER = {
  type: 'integer' as const,
  description: 'O número da issue (ex.: 12).',
};

const STATE = { type: 'string' as const, enum: ['open', 'closed', 'all'] };

const LIMIT = (max: number, fallback: number) => ({
  type: 'integer' as const,
  description: `Quantas (até ${max}, ${fallback} por omissão).`,
});

const accountLabel = (account: ConnectedAccount) =>
  account.displayName && account.displayName !== account.username
    ? `${account.displayName} (@${account.username})`
    : `@${account.username ?? '?'}`;

/** A conta GitHub a usar: a única, ou a que bate com o nome ou o login. */
export async function githubTarget(
  context: AgentContext,
  wanted?: string,
): Promise<ConnectedAccount | string> {
  const accounts = (
    await context.connectedAccountRepository.findAllByUser(
      context.userId,
      ConnectionProvider.GITHUB,
    )
  ).filter((account) => account.isActive && account.accessToken);
  if (!accounts.length) {
    return 'Não há nenhuma conta GitHub ligada. Liga-a em Apps ligadas → GitHub.';
  }
  const matches = wanted?.trim()
    ? accounts.filter((account) =>
        fold(accountLabel(account)).includes(fold(wanted.replace(/^@/, ''))),
      )
    : accounts;
  if (matches.length !== 1) {
    return `Diz qual a conta GitHub: ${accounts.map(accountLabel).join(', ')}.`;
  }
  return matches[0];
}

/** As etiquetas pedidas, em lista ou separadas por vírgulas. */
const labelsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === 'string' ? [value] : [])
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .map((item) => item.trim())
    .filter(Boolean);

const issueLine = (issue: GithubIssue) => {
  const labels = labelNames(issue);
  return `- #${issue.number} ${issue.title} — ${issue.state === 'open' ? 'aberta' : 'fechada'}, de ${issue.user?.login ?? '?'}, ${day(issue.created_at)}${labels.length ? `, [${labels.join(', ')}]` : ''}${issue.comments ? `, ${issue.comments} comentários` : ''}`;
};

export function buildGithubTools(context: AgentContext): AgentTool[] {
  const run =
    <T>(
      work: (
        github: GithubClient,
        input: T,
        account: ConnectedAccount,
      ) => Promise<string>,
    ) =>
    async (input: T & { account?: string }) => {
      const account = await githubTarget(context, input.account);
      if (typeof account === 'string') return account;
      try {
        return await work(
          createGithubClient(account.accessToken ?? ''),
          input,
          account,
        );
      } catch (error) {
        return `Falhou: ${error instanceof Error ? error.message : String(error)}`;
      }
    };

  return [
    {
      name: 'github_overview',
      description:
        'A conta GitHub ligada: de quem é o token, os âmbitos (nos tokens clássicos), quando expira e quantos pedidos à API ainda há nesta hora.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (github) => {
        const [checked, rate] = await Promise.all([
          github.user(),
          github.rateLimit().catch(() => null),
        ]);
        return [
          `GitHub @${checked.user.login}${checked.user.name ? ` (${checked.user.name})` : ''}${checked.user.html_url ? ` — ${checked.user.html_url}` : ''}.`,
          checked.scopes
            ? `Token clássico, âmbitos: ${checked.scopes.join(', ') || 'nenhum'}.`
            : 'Token fine-grained (as permissões estão no GitHub, por repositório).',
          checked.expiresAt
            ? `O token expira ${lisbonStamp(checked.expiresAt)}.`
            : 'O token não tem data de fim.',
          rate
            ? `API: ${rate.remaining} de ${rate.limit} pedidos livres, renova ${lisbonStamp(rate.reset)}.`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
      }),
    },
    {
      name: 'github_repos',
      description:
        'Os repositórios do GitHub a que o token chega (do dono, de colaborador e das organizações), os mexidos há menos tempo primeiro: privado ou público, issues abertas e o último push. Filtra por texto no nome.',
      inputSchema: {
        type: 'object',
        properties: {
          search: { type: 'string' },
          limit: LIMIT(200, 50),
          account: ACCOUNT,
        },
      },
      handler: run(
        async (github, input: { search?: string; limit?: number }) => {
          const found = (await github.repos()).filter(
            (repo) =>
              !input.search ||
              fold(repo.full_name).includes(fold(input.search)),
          );
          if (!found.length) return 'Nenhum repositório.';
          const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
          return [
            `${found.length} repositórios${found.length > limit ? ` (mostro ${limit})` : ''}:`,
            ...found
              .slice(0, limit)
              .map(
                (repo) =>
                  `- ${repo.full_name} — ${repo.private ? 'privado' : 'público'}${repo.archived ? ', arquivado' : ''}${repo.fork ? ', fork' : ''}, ${repo.open_issues_count ?? 0} issues/PRs abertos, último push ${day(repo.pushed_at)}${repo.description ? ` — ${repo.description.slice(0, 120)}` : ''}`,
              ),
          ].join('\n');
        },
      ),
    },
    {
      name: 'github_issues',
      description:
        'As issues de um repositório do GitHub (sem os pull requests), as mais recentes primeiro; por omissão as abertas. Filtra por etiquetas e pelas mexidas desde uma data.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          state: STATE,
          labels: {
            type: 'string',
            description: 'Etiquetas separadas por vírgulas (têm de ter todas).',
          },
          since: {
            type: 'string',
            description:
              'Só as mexidas desde esta data (ISO, ex.: 2026-12-01).',
          },
          limit: LIMIT(100, 30),
          account: ACCOUNT,
        },
        required: ['repo'],
      },
      handler: run(
        async (
          github,
          input: {
            repo: string;
            state?: GithubIssueState;
            labels?: string;
            since?: string;
            limit?: number;
          },
        ) => {
          const since = input.since?.trim()
            ? new Date(input.since.trim())
            : null;
          const issues = await github.issues(input.repo, {
            state: input.state ?? 'open',
            labels: labelsOf(input.labels),
            since:
              since && !Number.isNaN(since.getTime())
                ? since.toISOString()
                : undefined,
            limit: input.limit,
          });
          return issues.length
            ? issues.map(issueLine).join('\n')
            : `Não há issues ${input.state === 'closed' ? 'fechadas' : input.state === 'all' ? '' : 'abertas'} em ${input.repo}.`;
        },
      ),
    },
    {
      name: 'github_issue',
      description:
        'Abre uma issue do GitHub: a descrição, as etiquetas e os comentários.',
      inputSchema: {
        type: 'object',
        properties: { repo: REPO, number: NUMBER, account: ACCOUNT },
        required: ['repo', 'number'],
      },
      handler: run(async (github, input: { repo: string; number: number }) => {
        const { issue, comments } = await github.issue(
          input.repo,
          input.number,
        );
        return [
          issueLine(issue).slice(2),
          issue.pull_request ? '(é um pull request)' : '',
          issue.body?.trim()
            ? `\n${issue.body.trim().slice(0, 6000)}`
            : '\n(sem descrição)',
          ...comments
            .slice(-20)
            .map(
              (comment) =>
                `\n${comment.user?.login ?? '?'}, ${day(comment.created_at)}: ${(comment.body ?? '').trim().slice(0, 2000)}`,
            ),
          `\n${issue.html_url}`,
        ]
          .filter(Boolean)
          .join('\n');
      }),
    },
    {
      name: 'github_pulls',
      description:
        'Os pull requests de um repositório do GitHub (por omissão os abertos), os mexidos há menos tempo primeiro: ramo, rascunho e se já entrou.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          state: STATE,
          limit: LIMIT(100, 20),
          account: ACCOUNT,
        },
        required: ['repo'],
      },
      handler: run(
        async (
          github,
          input: { repo: string; state?: GithubIssueState; limit?: number },
        ) => {
          const pulls = await github.pulls(
            input.repo,
            input.state ?? 'open',
            input.limit ?? 20,
          );
          if (!pulls.length) return `Não há pull requests em ${input.repo}.`;
          return pulls
            .map(
              (pull) =>
                `- #${pull.number} ${pull.title} — ${pull.merged_at ? 'entrou' : pull.state === 'open' ? 'aberto' : 'fechado'}${pull.draft ? ' (rascunho)' : ''}, ${pull.head?.ref ?? '?'} → ${pull.base?.ref ?? '?'}, de ${pull.user?.login ?? '?'}, ${day(pull.updated_at ?? pull.created_at)}`,
            )
            .join('\n');
        },
      ),
    },
    {
      name: 'github_runs',
      description:
        'As últimas execuções do GitHub Actions (CI) de um repositório e como acabaram. Filtra pelo estado (ex.: failure, success, in_progress) e pelo ramo.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          status: { type: 'string' },
          branch: { type: 'string' },
          limit: LIMIT(50, 10),
          account: ACCOUNT,
        },
        required: ['repo'],
      },
      handler: run(
        async (
          github,
          input: {
            repo: string;
            status?: string;
            branch?: string;
            limit?: number;
          },
        ) => {
          const runs = await github.workflowRuns(
            input.repo,
            { status: input.status, branch: input.branch },
            input.limit ?? 10,
          );
          if (!runs.length)
            return `Não há execuções do Actions em ${input.repo}.`;
          return runs
            .map(
              (item) =>
                `- ${lisbonStamp(item.created_at)} ${item.name ?? '?'} #${item.run_number ?? item.id} — ${item.conclusion ?? item.status ?? '?'}, ramo ${item.head_branch ?? '?'} (${item.event ?? '?'})${item.display_title ? `: ${item.display_title.slice(0, 120)}` : ''} — ${item.html_url}`,
            )
            .join('\n');
        },
      ),
    },
    {
      name: 'github_create_issue',
      description:
        'Cria uma issue num repositório do GitHub, com título, descrição (markdown) e etiquetas. Faz só quando ele pedir.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          title: { type: 'string' },
          body: { type: 'string', description: 'A descrição, em markdown.' },
          labels: {
            type: 'string',
            description: 'Etiquetas separadas por vírgulas.',
          },
          account: ACCOUNT,
        },
        required: ['repo', 'title'],
      },
      handler: run(
        async (
          github,
          input: {
            repo: string;
            title: string;
            body?: string;
            labels?: string;
          },
        ) => {
          const issue = await github.createIssue(input.repo, {
            title: input.title,
            body: input.body,
            labels: labelsOf(input.labels),
          });
          return `Criei a issue #${issue.number} em ${input.repo}: ${issue.html_url}`;
        },
      ),
    },
    {
      name: 'github_comment',
      description:
        'Acrescenta um comentário (markdown) a uma issue ou a um pull request do GitHub.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          number: NUMBER,
          body: { type: 'string', description: 'O comentário, em markdown.' },
          account: ACCOUNT,
        },
        required: ['repo', 'number', 'body'],
      },
      handler: run(
        async (
          github,
          input: { repo: string; number: number; body: string },
        ) => {
          const comment = await github.comment(
            input.repo,
            input.number,
            input.body,
          );
          return `Comentei a #${input.number}${comment.html_url ? `: ${comment.html_url}` : '.'}`;
        },
      ),
    },
    {
      name: 'github_set_issue_state',
      description:
        'Fecha (closed) ou reabre (open) uma issue do GitHub. Fechar pede o sim dele.',
      inputSchema: {
        type: 'object',
        properties: {
          repo: REPO,
          number: NUMBER,
          state: { type: 'string', enum: ['open', 'closed'] },
          account: ACCOUNT,
        },
        required: ['repo', 'number', 'state'],
      },
      handler: run(
        async (
          github,
          input: { repo: string; number: number; state: 'open' | 'closed' },
        ) => {
          const issue = await github.setIssueState(
            input.repo,
            input.number,
            input.state,
          );
          return `A #${issue.number} ficou ${issue.state === 'closed' ? 'fechada' : 'aberta'}: ${issue.html_url}`;
        },
      ),
    },
  ];
}
