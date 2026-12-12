import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { JwtPayload } from '../jwt-payload.interface';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  sessionCookieOptions,
} from '../session-cookie';
import { SESSION_AUDIENCE } from '../token-audience';
import { PrismaUserRepository } from 'src/user/repositories/prisma/prisma-user-repository';
import {
  SessionTokenPayload,
  validateSession,
} from '../helpers/validateSession';
import { renewSession } from '../helpers/renewSession';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly userRepository: PrismaUserRepository,
    private readonly jwtService: JwtService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) =>
          (req?.cookies as Record<string, string> | undefined)?.[
            SESSION_COOKIE
          ] ?? null,
      ]),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET')!,
      // Só tokens de sessão: o state do OAuth do Google é assinado com o mesmo segredo.
      audience: SESSION_AUDIENCE,
      algorithms: ['HS256'],
      passReqToCallback: true,
    });
  }

  /**
   * Valida a sessão e, quando o token já tem mais de uma hora, manda um cookie renovado:
   * quem usa a app não sai ao fim de SESSION_IDLE_MS; quem a deixa parada, sai.
   */
  async validate(
    req: Request,
    payload: SessionTokenPayload,
  ): Promise<JwtPayload> {
    const user = await validateSession(payload, this.userRepository);
    const renewed = renewSession(payload, user, this.jwtService);
    if (renewed && req?.res && !req.res.headersSent) {
      req.res.cookie(SESSION_COOKIE, renewed, {
        ...sessionCookieOptions(req),
        maxAge: SESSION_MAX_AGE_MS,
      });
    }
    return user;
  }
}
