import { googleFetch } from './googleFetch';

describe('googleFetch', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());

  const status = (code: number, headers: Record<string, string> = {}) =>
    Promise.resolve(new Response('{}', { status: code, headers }));

  it('com 429 espera e repete', async () => {
    fetchMock
      .mockImplementationOnce(() => status(429, { 'retry-after': '0.01' }))
      .mockImplementationOnce(() => status(200));
    const response = await googleFetch('https://tasks.example.com/x');
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('uma escrita com 5xx não se repete (podia ficar feita duas vezes)', async () => {
    fetchMock.mockImplementation(() => status(503));
    const response = await googleFetch('https://tasks.example.com/x', {
      method: 'POST',
    });
    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('um Retry-After grande desiste logo', async () => {
    fetchMock.mockImplementation(() => status(429, { 'retry-after': '600' }));
    const response = await googleFetch('https://tasks.example.com/x');
    expect(response.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
