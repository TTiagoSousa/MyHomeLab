import { JwtService } from '@nestjs/jwt';
import { GOOGLE_OAUTH_STATE_AUDIENCE } from 'src/auth/token-audience';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { handleGoogleCallback } from './handleGoogleCallback';

const jwt = new JwtService({ secret: 'segredo-de-teste' });
const repository = {} as PrismaConnectedAccountRepository;

function stateWith(nonce?: string): string {
  return jwt.sign(
    { userId: 'user-1', kind: 'gmail', ...(nonce ? { nonce } : {}) },
    { expiresIn: '10m', audience: GOOGLE_OAUTH_STATE_AUDIENCE },
  );
}

describe('handleGoogleCallback', () => {
  it('recusa o state quando o cookie do browser não traz o mesmo nonce', async () => {
    const result = await handleGoogleCallback(
      undefined,
      stateWith('nonce-a'),
      'access_denied',
      'nonce-b',
      jwt,
      repository,
    );
    expect(result).toEqual({ kind: 'gmail', error: 'failed' });
  });

  it('recusa o state sem nonce (de outro browser ou de antes)', async () => {
    const result = await handleGoogleCallback(
      undefined,
      stateWith(),
      'access_denied',
      undefined,
      jwt,
      repository,
    );
    expect(result.error).toBe('failed');
  });

  it('com o mesmo nonce segue (aqui o utilizador cancelou no Google)', async () => {
    const result = await handleGoogleCallback(
      undefined,
      stateWith('nonce-a'),
      'access_denied',
      'nonce-a',
      jwt,
      repository,
    );
    expect(result).toEqual({ kind: 'gmail', error: 'cancelled' });
  });
});
