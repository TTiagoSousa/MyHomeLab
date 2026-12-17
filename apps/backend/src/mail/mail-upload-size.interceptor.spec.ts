import {
  CallHandler,
  ExecutionContext,
  PayloadTooLargeException,
} from '@nestjs/common';
import { of } from 'rxjs';
import { MailUploadSizeInterceptor } from './mail-upload-size.interceptor';

const contextFor = (length?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        headers: length ? { 'content-length': length } : {},
      }),
    }),
  }) as unknown as ExecutionContext;

describe('MailUploadSizeInterceptor', () => {
  const handler: CallHandler = { handle: () => of('ok') };
  const interceptor = new MailUploadSizeInterceptor();

  it('recusa um pedido maior do que os 25 MB do Gmail antes de ler os anexos', () => {
    expect(() =>
      interceptor.intercept(contextFor(String(40 * 1024 * 1024)), handler),
    ).toThrow(PayloadTooLargeException);
  });

  it('deixa passar um pedido dentro do limite ou sem tamanho', () => {
    expect(() =>
      interceptor.intercept(contextFor(String(5 * 1024 * 1024)), handler),
    ).not.toThrow();
    expect(() => interceptor.intercept(contextFor(), handler)).not.toThrow();
  });
});
