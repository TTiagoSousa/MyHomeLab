import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { workflowNodeEffects } from 'src/agent/helpers/workflowNodeEffects';
import { NodeContext } from './nodeContext';
import { runGithub } from './runGithub';

const comment = jest.fn(() =>
  Promise.resolve({ id: 9, html_url: 'https://github.com/c/9' }),
);
const setIssueState = jest.fn((_repo: string, number: number, state: string) =>
  Promise.resolve({
    number,
    state,
    html_url: `https://github.com/i/${number}`,
  }),
);
jest.mock('src/github/github.client', () => ({
  ...jest.requireActual<object>('src/github/github.client'),
  createGithubClient: () => ({ comment, setIssueState }),
}));

let accounts = [{ id: 'g1', isActive: true, accessToken: 'x' }];

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'github', type: 'github', config },
    outputs: { quando: { repo: 'dono/repo', number: 7 } },
    deps: { accounts: { findAllByUser: () => Promise.resolve(accounts) } },
  }) as unknown as NodeContext;

describe('GitHub', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    accounts = [{ id: 'g1', isActive: true, accessToken: 'x' }];
  });

  it('comenta a issue do "Quando" com as fichas trocadas', async () => {
    const result = await runGithub(
      context({
        operation: 'issue.comment',
        repo: '{{quando.repo}}',
        number: '{{quando.number}}',
        body: 'Estudo da #{{quando.number}}',
      }),
    );
    expect(comment).toHaveBeenCalledWith('dono/repo', 7, 'Estudo da #7');
    expect(result.output).toEqual({
      number: 7,
      url: 'https://github.com/c/9',
      commentId: 9,
    });
  });

  it('fecha uma issue e recusa um repositório sem dono', async () => {
    await runGithub(
      context({ operation: 'issue.close', repo: 'dono/repo', number: 3 }),
    );
    expect(setIssueState).toHaveBeenCalledWith('dono/repo', 3, 'closed');
    await expect(
      runGithub(context({ operation: 'issue.close', repo: 'repo', number: 3 })),
    ).rejects.toThrow('dono/nome');
  });

  it('com duas contas pede para escolher', async () => {
    accounts = [...accounts, { id: 'g2', isActive: true, accessToken: 'y' }];
    await expect(
      runGithub(context({ operation: 'issue.close', repo: 'a/b', number: 1 })),
    ).rejects.toThrow('escolhe uma');
  });

  it('só as leituras correm num teste simulado; fechar pede o sim', () => {
    const node = (operation: string) => ({
      type: 'github' as const,
      config: { operation },
    });
    expect(isWriteNode(node('issues.list'))).toBe(false);
    expect(isWriteNode(node('runs.list'))).toBe(false);
    expect(isWriteNode(node('issue.comment'))).toBe(true);
    const effects = workflowNodeEffects([
      { id: 'a', type: 'github', config: { operation: 'issue.close' } },
      { id: 'b', type: 'github', config: { operation: 'issues.list' } },
    ]);
    expect(effects.risky).toEqual(['a (github issue.close)']);
    expect(effects.requirements).toEqual([
      ['github', 'write'],
      ['github', 'read'],
    ]);
  });

  it('os modelos do GitHub começam pelo "Quando" do GitHub', () => {
    for (const key of ['github-issue-to-task', 'github-issue-study']) {
      const template = WORKFLOW_TEMPLATES.find((item) => item.key === key)!;
      expect(template.nodes[0]).toMatchObject({
        type: 'trigger',
        config: { mode: 'github' },
      });
    }
  });
});
