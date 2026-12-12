import { randomBytes } from 'crypto';
import type { CookieOptions, Request } from 'express';

/**
 * O nonce do consentimento Google: vai no `state` e num cookie httpOnly do browser que
 * começou a ligação. O callback só aceita se os dois baterem certo, por isso um link de
 * consentimento aberto noutro browser (o de outra pessoa) não liga nada.
 */
export const GOOGLE_OAUTH_NONCE_COOKIE = 'google_oauth_nonce';

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function newGoogleOAuthNonce(): string {
  return randomBytes(24).toString('base64url');
}

/**
 * `lax` e não `strict`: o regresso do Google é uma navegação vinda de outro site e um
 * cookie `strict` não ia com ela. O `secure` segue o pedido, como o da sessão.
 */
export function googleOAuthNonceCookieOptions(req: Request): CookieOptions {
  return {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: TEN_MINUTES_MS,
  };
}
