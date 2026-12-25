import {
  createGithubClient,
  labelNames,
  parseGithubRepo,
} from './github.client';

const reply = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    }),
  );

describe('cliente do GitHub', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());

  it('manda o token e os cabeçalhos da API e lê os âmbitos e a validade', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply({ login: 'octocat', name: 'Octo' }, 200, {
        'x-oauth-scopes': 'repo, read:org',
        'github-authentication-token-expiration': '2027-01-31 10:00:00 UTC',
      }),
    );
    const { user, scopes, expiresAt } =
      await createGithubClient('ghp_x').user();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/user');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer ghp_x',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'MyHomeLab',
    });
    expect(user.login).toBe('octocat');
    expect(scopes).toEqual(['repo', 'read:org']);
    expect(expiresAt).toBe('2027-01-31T10:00:00.000Z');
  });

  it('num token fine-grained não há âmbitos', async () => {
    fetchMock.mockImplementationOnce(() => reply({ login: 'octocat' }));
    const { scopes, expiresAt } = await createGithubClient('t').user();
    expect(scopes).toBeNull();
    expect(expiresAt).toBeNull();
  });

  it('tira os pull requests da lista das issues e passa os filtros', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply([
        { number: 2, title: 'PR', pull_request: {} },
        { number: 1, title: 'Bug', labels: [{ name: 'bug' }, 'ui'] },
      ]),
    );
    const issues = await createGithubClient('t').issues('dono/repo', {
      labels: ['bug', 'ui'],
    });
    expect(issues.map((issue) => issue.number)).toEqual([1]);
    expect(labelNames(issues[0])).toEqual(['bug', 'ui']);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('/repos/dono/repo/issues?');
    expect(url).toContain('state=open');
    expect(url).toContain('labels=bug%2Cui');
  });

  it('pagina os repositórios até não haver mais', async () => {
    const page = (count: number, from: number) =>
      Array.from({ length: count }, (_, index) => ({
        full_name: `dono/r${from + index}`,
      }));
    fetchMock
      .mockImplementationOnce(() => reply(page(100, 0)))
      .mockImplementationOnce(() => reply(page(20, 100)));
    const repos = await createGithubClient('t').repos();
    expect(repos).toHaveLength(120);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0] as string).toContain('page=2');
  });

  it('fecha uma issue com PATCH', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply({ number: 3, state: 'closed' }),
    );
    await createGithubClient('t').setIssueState('dono/repo', 3, 'closed');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/dono/repo/issues/3');
    expect(init?.method).toBe('PATCH');
    expect(init?.body).toBe(JSON.stringify({ state: 'closed' }));
  });

  it('explica o token recusado, a falta de acesso e o limite', async () => {
    const client = createGithubClient('t');
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'Bad credentials' }, 401),
    );
    await expect(client.user()).rejects.toThrow('recusou o token');
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'Not Found' }, 404),
    );
    await expect(client.issues('dono/repo')).rejects.toThrow('não encontrou');
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'Resource not accessible' }, 403),
    );
    await expect(client.comment('dono/repo', 1, 'olá')).rejects.toThrow(
      'não tem acesso',
    );
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'API rate limit exceeded' }, 403, {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '1798000000',
      }),
    );
    await expect(client.pulls('dono/repo')).rejects.toThrow('limite');
  });

  it('só aceita repositórios "dono/nome" (também o endereço)', () => {
    expect(parseGithubRepo(' https://github.com/dono/repo.git ')).toBe(
      'dono/repo',
    );
    expect(() => parseGithubRepo('repo')).toThrow('dono/nome');
    expect(() => parseGithubRepo('a/b/c')).toThrow('dono/nome');
  });
});
