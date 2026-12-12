import { appMcpAccessToken } from './appMcp';

describe('appMcpAccessToken', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());
  beforeAll(() => {
    process.env.GOOGLE_AGENT_CLIENT_ID = 'id';
    process.env.GOOGLE_AGENT_CLIENT_SECRET = 'secret';
  });

  const ok = (token: string) =>
    Promise.resolve(
      new Response(JSON.stringify({ access_token: token, expires_in: 3600 }), {
        status: 200,
      }),
    );

  it('guarda o token entre voltas e só pede outro com fresh', async () => {
    fetchMock.mockImplementationOnce(() => ok('t1'));
    fetchMock.mockImplementationOnce(() => ok('t2'));
    expect(await appMcpAccessToken('refresh-cache')).toBe('t1');
    expect(await appMcpAccessToken('refresh-cache')).toBe('t1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await appMcpAccessToken('refresh-cache', { fresh: true })).toBe(
      't2',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
