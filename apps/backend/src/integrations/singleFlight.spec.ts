import { secretFingerprint } from './secretFingerprint';
import { singleFlight } from './singleFlight';

describe('singleFlight', () => {
  it('dois pedidos ao mesmo tempo fazem um só login', async () => {
    const once = singleFlight<string>();
    let calls = 0;
    const login = () =>
      new Promise<string>((resolve) => {
        calls++;
        setTimeout(() => resolve('token'), 5);
      });
    const [a, b] = await Promise.all([once('k', login), once('k', login)]);
    expect([a, b]).toEqual(['token', 'token']);
    expect(calls).toBe(1);
    await once('k', login);
    expect(calls).toBe(2);
  });

  it('um erro não fica guardado', async () => {
    const once = singleFlight<string>();
    await expect(
      once('k', () => Promise.reject(new Error('x'))),
    ).rejects.toThrow('x');
    await expect(once('k', () => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

describe('secretFingerprint', () => {
  it('outro segredo, outra impressão; nunca o segredo', () => {
    expect(secretFingerprint('a')).not.toBe(secretFingerprint('b'));
    expect(secretFingerprint('segredo')).not.toContain('segredo');
  });
});
