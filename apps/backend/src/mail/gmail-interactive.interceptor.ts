import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from, lastValueFrom } from 'rxjs';
import { withGmailPriority } from 'src/email-rule/google/gmailQuota';

/**
 * Os pedidos do Email (o que ele está a fazer agora: abrir, ler, arquivar, enviar) passam
 * à frente na quota do Gmail das regras, do histórico e da primeira cópia.
 */
@Injectable()
export class GmailInteractiveInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return from(
      withGmailPriority('interactive', () =>
        lastValueFrom(next.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
