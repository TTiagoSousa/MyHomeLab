import {
  GithubClient,
  GithubIssue,
  GithubIssueState,
  createGithubClient,
  labelNames,
  parseGithubRepo,
  parseIssueNumber,
} from 'src/github/github.client';
import { renderTemplate } from '../helpers/renderTemplate';
import { GithubOperation, githubOperation } from '../githubOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';
import { githubAccount } from './githubAccess';

/**
 * O nó "GitHub", sem IA: as issues (ler, criar, comentar, fechar e reabrir), os pull
 * requests e o CI (Actions) de um repositório, com o token guardado em Apps ligadas →
 * GitHub. O repositório, o número, o título, o texto e as etiquetas aceitam {{…}} (ex.: a
 * issue que disparou o "Quando").
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** Um campo do passo com as fichas trocadas (também números escritos à mão). */
const field = (context: NodeContext, key: string) => {
  const value = context.node.config[key];
  const text =
    typeof value === 'number' ? String(value) : configText(context, key);
  return renderTemplate(text, context.outputs).trim();
};

const labelsField = (context: NodeContext) =>
  field(context, 'labels')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);

const stateField = (context: NodeContext): GithubIssueState => {
  const state = configText(context, 'state');
  return state === 'closed' || state === 'all' ? state : 'open';
};

const limitField = (context: NodeContext, fallback: number, max: number) =>
  Math.min(
    max,
    Math.max(1, Math.round(Number(context.node.config.limit) || fallback)),
  );

/** Uma issue como sai nos dados do passo (e do "Quando" do GitHub). */
export const issueOutput = (issue: GithubIssue) => ({
  number: issue.number,
  title: issue.title,
  body: issue.body ?? '',
  state: issue.state,
  url: issue.html_url,
  labels: labelNames(issue),
  author: issue.user?.login ?? '',
  createdAt: issue.created_at,
  updatedAt: issue.updated_at ?? issue.created_at,
  comments: issue.comments ?? 0,
});

const issueText = (issue: GithubIssue) =>
  `#${issue.number} ${issue.title}${labelNames(issue).length ? ` [${labelNames(issue).join(', ')}]` : ''} — ${issue.user?.login ?? '?'}`;

type Runner = (
  github: GithubClient,
  repo: string,
  context: NodeContext,
) => Promise<NodeResult>;

const RUNNERS: Record<GithubOperation, Runner> = {
  'issues.list': async (github, repo, context) => {
    const issues = await github.issues(repo, {
      state: stateField(context),
      labels: labelsField(context),
      limit: limitField(context, 30, 100),
    });
    return done(
      {
        count: issues.length,
        issues: issues.map(issueOutput),
        text: issues.map(issueText).join('\n'),
      },
      `${issues.length} issues em ${repo}`,
    );
  },
  'issue.get': async (github, repo, context) => {
    const { issue, comments } = await github.issue(
      repo,
      parseIssueNumber(field(context, 'number')),
    );
    const body = issue.body ?? '';
    return done(
      {
        ...issueOutput(issue),
        comments: comments.map((comment) => ({
          author: comment.user?.login ?? '',
          body: comment.body ?? '',
          createdAt: comment.created_at,
          url: comment.html_url ?? '',
        })),
        text: [
          issueText(issue),
          body.trim(),
          ...comments.map(
            (comment) =>
              `${comment.user?.login ?? '?'}: ${(comment.body ?? '').trim()}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
      `#${issue.number} ${issue.title.slice(0, 80)} (${issue.state}, ${comments.length} comentários)`,
    );
  },
  'issue.create': async (github, repo, context) => {
    const issue = await github.createIssue(repo, {
      title: field(context, 'title'),
      body: field(context, 'body'),
      labels: labelsField(context),
    });
    return done(
      { number: issue.number, url: issue.html_url, title: issue.title },
      `criou a #${issue.number} em ${repo}`,
    );
  },
  'issue.comment': async (github, repo, context) => {
    const number = parseIssueNumber(field(context, 'number'));
    const comment = await github.comment(repo, number, field(context, 'body'));
    return done(
      { number, url: comment.html_url ?? '', commentId: comment.id },
      `comentou a #${number} em ${repo}`,
    );
  },
  'issue.close': async (github, repo, context) => {
    const issue = await github.setIssueState(
      repo,
      parseIssueNumber(field(context, 'number')),
      'closed',
    );
    return done(
      { number: issue.number, state: issue.state, url: issue.html_url },
      `fechou a #${issue.number} em ${repo}`,
    );
  },
  'issue.reopen': async (github, repo, context) => {
    const issue = await github.setIssueState(
      repo,
      parseIssueNumber(field(context, 'number')),
      'open',
    );
    return done(
      { number: issue.number, state: issue.state, url: issue.html_url },
      `reabriu a #${issue.number} em ${repo}`,
    );
  },
  'pulls.list': async (github, repo, context) => {
    const pulls = await github.pulls(
      repo,
      stateField(context),
      limitField(context, 30, 100),
    );
    return done(
      {
        count: pulls.length,
        pulls: pulls.map((pull) => ({
          number: pull.number,
          title: pull.title,
          state: pull.state,
          url: pull.html_url,
          author: pull.user?.login ?? '',
          draft: pull.draft === true,
          merged: Boolean(pull.merged_at),
          head: pull.head?.ref ?? '',
          base: pull.base?.ref ?? '',
          updatedAt: pull.updated_at ?? pull.created_at,
        })),
        text: pulls
          .map(
            (pull) =>
              `#${pull.number} ${pull.title} — ${pull.user?.login ?? '?'} (${pull.head?.ref ?? '?'} → ${pull.base?.ref ?? '?'})`,
          )
          .join('\n'),
      },
      `${pulls.length} pull requests em ${repo}`,
    );
  },
  'runs.list': async (github, repo, context) => {
    const runs = await github.workflowRuns(
      repo,
      { status: field(context, 'status'), branch: field(context, 'branch') },
      limitField(context, 10, 50),
    );
    const failed = runs.filter((run) => run.conclusion === 'failure').length;
    return done(
      {
        count: runs.length,
        runs: runs.map((run) => ({
          id: run.id,
          name: run.name ?? '',
          title: run.display_title ?? '',
          status: run.status ?? '',
          conclusion: run.conclusion ?? '',
          branch: run.head_branch ?? '',
          event: run.event ?? '',
          url: run.html_url,
          createdAt: run.created_at,
        })),
        failed,
        text: runs
          .map(
            (run) =>
              `${run.name ?? '?'} #${run.run_number ?? run.id} — ${run.conclusion ?? run.status ?? '?'} (${run.head_branch ?? '?'})`,
          )
          .join('\n'),
      },
      `${runs.length} execuções em ${repo}${failed ? `, ${failed} falharam` : ''}`,
    );
  },
};

/** "GitHub": a operação escolhida no repositório escolhido. */
export const runGithub: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'issues.list';
  if (!githubOperation(operation)) {
    throw new Error(
      `Escolhe a operação do GitHub ("${operation}" não existe).`,
    );
  }
  const account = await githubAccount(
    context.deps.accounts,
    context.userId,
    configText(context, 'accountId'),
  );
  const repo = parseGithubRepo(field(context, 'repo'));
  return RUNNERS[operation as GithubOperation](
    createGithubClient(account.accessToken ?? ''),
    repo,
    context,
  );
};
