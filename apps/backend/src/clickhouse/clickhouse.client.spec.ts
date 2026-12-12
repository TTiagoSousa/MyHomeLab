import {
  createClickhouseClient,
  normalizeClickhouseUrl,
} from './clickhouse.client';
import { AppIntegrationError } from 'src/integrations/app-integration.error';

const reply = (
  body: string,
  status = 200,
  headers: Record<string, string> = {},
) => Promise.resolve(new Response(body, { status, headers }));

describe('clickhouse client', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());

  it('drops /play from a pasted address', () => {
    expect(normalizeClickhouseUrl('https://ch.exemplo.com/play?user=x')).toBe(
      'https://ch.exemplo.com',
    );
    expect(normalizeClickhouseUrl('http://10.0.0.5:8123/')).toBe(
      'http://10.0.0.5:8123',
    );
  });

  it('sends reads with the login headers, readonly and the row cap', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply(
        JSON.stringify({
          meta: [{ name: 'name', type: 'String' }],
          data: [{ name: 'default' }],
          rows: 1,
        }),
      ),
    );
    const result = await createClickhouseClient(
      'https://ch.exemplo.com/play',
      'default',
      'segredo',
    ).select('SELECT name FROM system.databases;', 50);
    expect(result.data).toEqual([{ name: 'default' }]);
    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url as string);
    expect(parsed.origin + parsed.pathname).toBe('https://ch.exemplo.com/');
    expect(parsed.searchParams.get('readonly')).toBe('2');
    expect(parsed.searchParams.get('max_result_rows')).toBe('50');
    expect(parsed.searchParams.get('default_format')).toBe('JSON');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      'X-ClickHouse-User': 'default',
      'X-ClickHouse-Key': 'segredo',
    });
    expect(init?.body).toBe('SELECT name FROM system.databases');
  });

  it('retries without settings for a readonly user', async () => {
    fetchMock
      .mockImplementationOnce(() =>
        reply(
          "Code: 164. DB::Exception: Cannot modify 'readonly' setting in readonly mode. (READONLY)",
          500,
          { 'X-ClickHouse-Exception-Code': '164' },
        ),
      )
      .mockImplementationOnce(() =>
        reply(
          JSON.stringify({ meta: [], data: [{ a: 1 }, { a: 2 }], rows: 2 }),
        ),
      );
    const result = await createClickhouseClient(
      'https://ch.exemplo.com',
      'leitor',
      'x',
    ).select('SELECT 1', 1);
    expect(result.data).toEqual([{ a: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]?.body).toBe(
      'SELECT * FROM (\nSELECT 1\n) LIMIT 1',
    );
  });

  it('never retries a write refused by readonly (code 164) without readonly', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply(
        'Code: 164. DB::Exception: default: Cannot execute query in readonly mode. (READONLY)',
        500,
        { 'X-ClickHouse-Exception-Code': '164' },
      ),
    );
    await expect(
      createClickhouseClient('https://ch.exemplo.com', 'a', 'b').select(
        'SELECT * FROM x WHERE 1 = 1',
      ),
    ).rejects.toThrow(/readonly/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    'INSERT INTO t VALUES (1)',
    'DROP TABLE t',
    'ALTER TABLE t DELETE WHERE 1',
    'KILL QUERY WHERE 1',
    'SYSTEM SHUTDOWN',
    '/* select */ DROP TABLE t',
    '-- select\nTRUNCATE t',
  ])('refuses "%s" as a read before sending it', async (sql) => {
    const client = createClickhouseClient('https://ch.exemplo.com', 'a', 'b');
    await expect(client.select(sql)).rejects.toThrow(/Só leitura/);
    await expect(client.raw(sql)).rejects.toThrow(/Só leitura/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains a self-signed certificate instead of "fetch failed"', async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.reject(
        new TypeError('fetch failed', {
          cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' },
        }),
      ),
    );
    await expect(
      createClickhouseClient('https://ch.exemplo.com', 'a', 'b').version(),
    ).rejects.toThrow(/self-signed/);
  });

  it('maps authentication failures', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply(
        'Code: 516. DB::Exception: default: Authentication failed. (AUTHENTICATION_FAILED)',
        516,
        { 'X-ClickHouse-Exception-Code': '516' },
      ),
    );
    await expect(
      createClickhouseClient(
        'https://ch.exemplo.com',
        'default',
        'mau',
      ).version(),
    ).rejects.toBeInstanceOf(AppIntegrationError);
  });
});
