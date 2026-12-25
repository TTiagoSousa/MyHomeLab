/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await */
import { pollGithubTrigger } from './pollGithubTrigger';
import { createGithubClient } from 'src/github/github.client';

jest.mock('src/github/github.client', () => ({
  ...jest.requireActual('src/github/github.client'),
  createGithubClient: jest.fn(),
}));
jest.mock('../nodes/githubAccess', () => ({
  githubAccount: jest.fn(async () => ({ id: 'acc1', accessToken: 't' })),
}));

const listIssues = jest.fn();
(createGithubClient as jest.Mock).mockImplementation(() => ({
  issues: listIssues,
}));

/** O GitHub dá as issues da mais recente para a mais antiga. */
const issues = (...numbers: number[]) =>
  numbers.map((number) => ({
    number,
    title: `Issue ${number}`,
    body: `Corpo ${number}`,
    state: 'open',
    html_url: `https://github.com/dono/repo/issues/${number}`,
    user: { login: 'octocat' },
    labels: [{ name: 'bug' }, { name: 'ui' }],
    created_at: '2026-12-20T10:00:00Z',
  }));

const trigger = (config: Record<string, unknown> = {}) =>
  ({
    id: 'quando',
    type: 'trigger',
    name: 'Quando',
    note: '',
    x: 0,
    y: 0,
    config: { mode: 'github', repo: 'Dono/Repo', ...config },
  }) as any;

const KEY = 'acc1:dono/repo';

beforeEach(() => listIssues.mockReset());

describe('gatilho "Issue nova no GitHub"', () => {
  it('na primeira volta só marca as que já lá estão (não dispara pelo passado)', async () => {
    listIssues.mockResolvedValue(issues(3, 2, 1));
    const { issues: found, state } = await pollGithubTrigger(
      {} as any,
      'u1',
      trigger(),
      {},
    );
    expect(found).toHaveLength(0);
    expect(state[KEY].sort()).toEqual(['1', '2', '3']);
  });

  it('na primeira volta conta como novas as abertas depois de o gatilho ficar armado', async () => {
    const opened = issues(3, 2, 1);
    opened[0].created_at = '2026-12-23T16:06:00Z';
    listIssues.mockResolvedValue(opened);
    const { issues: found, state } = await pollGithubTrigger(
      {} as any,
      'u1',
      trigger(),
      {},
      new Date('2026-12-23T16:04:00Z'),
    );
    expect(found.map((issue) => issue.number)).toEqual([3]);
    expect(state[KEY].sort()).toEqual(['1', '2', '3']);
  });

  it('depois dá só as novas, da mais antiga para a mais recente, com as etiquetas pedidas', async () => {
    listIssues.mockResolvedValue(issues(5, 4, 3, 2, 1));
    const { issues: found, state } = await pollGithubTrigger(
      {} as any,
      'u1',
      trigger({ labels: 'bug, ui' }),
      { [KEY]: ['1', '2', '3'] },
    );
    expect(found.map((issue) => issue.number)).toEqual([4, 5]);
    expect(found[0]).toMatchObject({
      id: '4',
      accountId: 'acc1',
      repo: 'Dono/Repo',
      title: 'Issue 4',
      body: 'Corpo 4',
      url: 'https://github.com/dono/repo/issues/4',
      labels: 'bug, ui',
      author: 'octocat',
      createdAt: '2026-12-20T10:00:00Z',
    });
    expect(state[KEY]).toEqual(expect.arrayContaining(['4', '5']));
    expect(listIssues).toHaveBeenCalledWith(
      'Dono/Repo',
      expect.objectContaining({ state: 'open', labels: ['bug', 'ui'] }),
    );
  });

  it('numa volta trata no máximo 10; as outras ficam por ver para a seguinte', async () => {
    const numbers = Array.from({ length: 15 }, (_, index) => index + 1);
    listIssues.mockResolvedValue(issues(...[...numbers].reverse()));
    const { issues: found, state } = await pollGithubTrigger(
      {} as any,
      'u1',
      trigger(),
      { [KEY]: [] },
    );
    expect(found).toHaveLength(10);
    expect(found[0].number).toBe(1);
    expect(state[KEY]).not.toContain('15');
  });

  it('guarda no máximo 600 números', async () => {
    const seen = Array.from({ length: 600 }, (_, index) => `${index + 1000}`);
    listIssues.mockResolvedValue(issues(1));
    const { state } = await pollGithubTrigger({} as any, 'u1', trigger(), {
      [KEY]: seen,
    });
    expect(state[KEY]).toHaveLength(600);
    expect(state[KEY][599]).toBe('1');
    expect(state[KEY]).not.toContain('1000');
  });

  it('sem repositório não corre', async () => {
    await expect(
      pollGithubTrigger({} as any, 'u1', trigger({ repo: '' }), {}),
    ).rejects.toThrow('repositório');
  });
});
