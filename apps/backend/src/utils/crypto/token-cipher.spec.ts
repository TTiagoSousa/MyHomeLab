import { randomBytes } from 'crypto';
import { decryptToken, encryptToken } from './token-cipher';

describe('token-cipher', () => {
  beforeAll(() => {
    process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  });

  it('cifra e decifra', () => {
    expect(decryptToken(encryptToken('segredo'))).toBe('segredo');
  });

  it('recusa um tag truncado', () => {
    const [iv, tag, data] = encryptToken('segredo').split('.');
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    expect(() => decryptToken([iv, short, data].join('.'))).toThrow(
      'Formato de token cifrado inválido',
    );
  });

  it('recusa um valor alterado', () => {
    const [iv, tag, data] = encryptToken('segredo').split('.');
    const bytes = Buffer.from(data, 'base64');
    bytes[0] ^= 1;
    expect(() =>
      decryptToken([iv, tag, bytes.toString('base64')].join('.')),
    ).toThrow();
  });

  describe('rotação da chave', () => {
    const current = process.env.TOKEN_ENCRYPTION_KEY;
    afterEach(() => {
      process.env.TOKEN_ENCRYPTION_KEY = current;
      delete process.env.TOKEN_ENCRYPTION_KEY_PREVIOUS;
    });

    it('lê com a chave anterior um valor cifrado antes da troca', () => {
      const old = randomBytes(32).toString('base64');
      process.env.TOKEN_ENCRYPTION_KEY = old;
      const value = encryptToken('antigo');
      process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64');
      process.env.TOKEN_ENCRYPTION_KEY_PREVIOUS = old;
      expect(decryptToken(value)).toBe('antigo');
      expect(decryptToken(encryptToken('novo'))).toBe('novo');
    });

    it('sem chave anterior, um valor de outra chave continua a falhar', () => {
      process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64');
      const value = encryptToken('x');
      process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64');
      expect(() => decryptToken(value)).toThrow();
    });
  });
});
