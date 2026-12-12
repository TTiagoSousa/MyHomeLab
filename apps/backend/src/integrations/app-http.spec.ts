import { createServer, IncomingHttpHeaders, Server } from 'http';
import { AddressInfo } from 'net';
import { createAppHttp } from './app-http';

function listen(server: Server): Promise<number> {
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve((server.address() as AddressInfo).port),
    ),
  );
}

describe('createAppHttp', () => {
  let target: Server;
  let origin: Server;
  let seen: IncomingHttpHeaders | null;
  let originPort: number;

  beforeAll(async () => {
    target = createServer((req, res) => {
      seen = req.headers;
      res.setHeader('content-type', 'application/json');
      res.end('{"ok":true}');
    });
    const targetPort = await listen(target);
    origin = createServer((req, res) => {
      if (req.url === '/same') {
        res.writeHead(302, { location: '/landed' });
      } else if (req.url === '/landed') {
        seen = req.headers;
        res.setHeader('content-type', 'application/json');
        res.end('{"ok":true}');
        return;
      } else {
        res.writeHead(302, { location: `http://localhost:${targetPort}/x` });
      }
      res.end();
    });
    originPort = await listen(origin);
  });

  afterAll(() => {
    target.close();
    origin.close();
  });

  beforeEach(() => {
    seen = null;
  });

  it('não leva a chave da app para outro host num redirect', async () => {
    const request = createAppHttp('Teste', `http://127.0.0.1:${originPort}`, {
      headers: { 'x-api-key': 'chave-secreta' },
    });
    await request('/fora');
    expect(seen).not.toBeNull();
    expect(seen?.['x-api-key']).toBeUndefined();
  });

  it('no mesmo host a chave continua', async () => {
    const request = createAppHttp('Teste', `http://127.0.0.1:${originPort}`, {
      headers: { 'x-api-key': 'chave-secreta' },
    });
    await request('/same');
    expect(seen?.['x-api-key']).toBe('chave-secreta');
  });
});
