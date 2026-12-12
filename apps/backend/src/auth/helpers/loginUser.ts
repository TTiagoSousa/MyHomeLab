import { JwtService } from '@nestjs/jwt';
import { Role } from 'src/generated/prisma/client/client';
import { SESSION_AUDIENCE } from '../token-audience';

/**
 * Assina o cookie de sessão. O `ver` é o tokenVersion do utilizador neste momento: sair
 * (ou mudar a password) sobe-o e as sessões assinadas antes deixam de valer. O `at` é a
 * hora do login (segundos): as renovações guardam-na, para a sessão ter um fim absoluto.
 */
export function loginUser(
  user: { id: string; username: string; role: Role; tokenVersion: number },
  jwtService: JwtService,
  authTime: number = Math.floor(Date.now() / 1000),
) {
  const payload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    ver: user.tokenVersion,
    at: authTime,
  };
  return jwtService.sign(payload, { audience: SESSION_AUDIENCE });
}
