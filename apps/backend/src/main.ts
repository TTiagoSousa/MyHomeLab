import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { StatusLogger } from './system/helpers/statusLogger';
import { trustedProxies } from './utils/trustedProxies';
import { PrismaExceptionFilter } from './prisma/prismaException.filter';
import { requestRateLimit } from './utils/rateLimit/requestRateLimit';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new StatusLogger(),
    // Ao parar, fecha as ligações abertas (EventSource do chat e das páginas): sem
    // isto a paragem ficava à espera delas até o systemd a matar à força.
    forceCloseConnections: true,
  });

  // No container os pedidos chegam pelo nginx local; confiar nele (loopback) faz o
  // req.secure refletir o https do Nginx Proxy Manager, que decide o cookie seguro.
  // O TRUSTED_PROXIES junta o próprio NPM: sem ele o req.ip era o do NPM para todos e
  // o travão do login bloqueava toda a gente. Ligações diretas de outros IPs
  // continuam a não poder fingir o protocolo nem o endereço.
  app.set('trust proxy', trustedProxies());

  // Antes de ler o corpo e os cookies: quem martela a API leva 429 logo à entrada.
  app.use(requestRateLimit());

  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
    }),
  );

  // Duplicados e registos em falta do Prisma dão 409/404 em vez de 500.
  app.useGlobalFilters(
    new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  app.enableCors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  });

  // O systemd para o serviço com SIGTERM; sem isto o Nest não corre o
  // onModuleDestroy e as ligações ao Postgres ficam por fechar.
  app.enableShutdownHooks();

  // No container o backend só precisa de ouvir o nginx (HOST=127.0.0.1); em
  // desenvolvimento fica em todas as interfaces, como antes.
  const port = process.env.PORT ?? 3000;
  const host = process.env.HOST ?? '0.0.0.0';
  await app.listen(port, host);
}

// Uma promessa esquecida que falha (um "void x.then(...)" sem catch) fica no registo em
// vez de passar despercebida ou, conforme a versão do Node, derrubar o processo.
process.on('unhandledRejection', (reason: unknown) => {
  new Logger('Process').error(
    `Promessa rejeitada sem tratamento: ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`,
  );
});

void bootstrap();
