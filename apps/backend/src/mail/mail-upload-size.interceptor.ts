import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { MAIL_MAX_ATTACHMENT_BYTES } from './helpers/sendMail';

/** Folga para os campos do email e as fronteiras do multipart. */
const MULTIPART_OVERHEAD_BYTES = 2 * 1024 * 1024;

/**
 * Recusa o envio pelo tamanho do pedido antes de o multer guardar os anexos em memória: o
 * limite do multer é por ficheiro, e 20 anexos de 25 MB chegavam aos 500 MB.
 */
@Injectable()
export class MailUploadSizeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const length = Number(request.headers['content-length']);
    if (
      Number.isFinite(length) &&
      length > MAIL_MAX_ATTACHMENT_BYTES + MULTIPART_OVERHEAD_BYTES
    ) {
      throw new PayloadTooLargeException(
        'Os anexos passam de 25 MB: o Gmail não deixa enviar. Tira algum ou manda um link.',
      );
    }
    return next.handle();
  }
}
