import { fetchSameOrigin } from './fetchSameOrigin';

describe('fetchSameOrigin', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());

  const redirect = (status: number, location: string) =>
    new Response(null, { status, headers: { location } });

  it('follows a redirect inside the same origin keeping the key', async () => {
    fetchMock
      .mockResolvedValueOnce(redirect(301, '/api/v2/'))
      .mockResolvedValueOnce(new Response('ok'));
    const response = await fetchSameOrigin('http://app.test/api/', {
      headers: { 'X-API-Key': 'k' },
    });
    expect(await response.text()).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('http://app.test/api/v2/');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      redirect: 'manual',
      headers: { 'X-API-Key': 'k' },
    });
  });

  it('does not follow a redirect to another host', async () => {
    fetchMock.mockResolvedValueOnce(redirect(302, 'https://evil.example.com/'));
    const response = await fetchSameOrigin('http://app.test/api/', {
      headers: { 'X-API-Key': 'k' },
    });
    expect(response.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not follow a change of scheme or port', async () => {
    fetchMock.mockResolvedValueOnce(redirect(307, 'http://app.test:8080/api/'));
    const response = await fetchSameOrigin('http://app.test/api/');
    expect(response.status).toBe(307);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns a POST into a GET on 303', async () => {
    fetchMock
      .mockResolvedValueOnce(redirect(303, '/done'))
      .mockResolvedValueOnce(new Response('ok'));
    await fetchSameOrigin('http://app.test/run', { method: 'POST', body: 'x' });
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'GET',
      body: undefined,
    });
  });

  it('stops after too many redirects', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(redirect(302, '/loop')));
    const response = await fetchSameOrigin('http://app.test/loop');
    expect(response.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
