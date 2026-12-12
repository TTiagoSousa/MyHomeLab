import { JwtService } from '@nestjs/jwt';
import { JwtPayload } from '../jwt-payload.interface';
import { SESSION_RENEW_AFTER_MS } from '../session-cookie';
import { loginUser } from './loginUser';
import { SessionTokenPayload, sessionAuthTime } from './validateSession';

/**
 * Um token novo para a mesma sessão quando o atual já tem mais de
 * SESSION_RENEW_AFTER_MS, ou null. Mantém o `at` (a hora do login), por isso a renovação
 * empurra só o fim por inatividade, nunca o fim absoluto. Chamar só depois do
 * validateSession (o `ver` já bate com a base de dados).
 */
export function renewSession(
  payload: SessionTokenPayload,
  user: JwtPayload,
  jwtService: JwtService,
  now: number = Date.now(),
): string | null {
  if (typeof payload.iat !== 'number' || typeof payload.ver !== 'number') {
    return null;
  }
  if (now - payload.iat * 1000 < SESSION_RENEW_AFTER_MS) return null;
  const authTime = sessionAuthTime(payload) ?? payload.iat;
  return loginUser(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: payload.ver,
    },
    jwtService,
    authTime,
  );
}
