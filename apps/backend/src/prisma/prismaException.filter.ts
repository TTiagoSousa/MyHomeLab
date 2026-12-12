import {
  ArgumentsHost,
  Catch,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from 'src/generated/prisma/client/client';

/**
 * Traduz os erros conhecidos do Prisma que escapam aos serviços em respostas
 * claras, em vez do 500 genérico: duplicado (P2002) → 409, registo em falta
 * (P2025) → 404, registo ainda ligado a outro (P2003) → 409. Os restantes
 * seguem para o filtro base do Nest (500).
 */
export function prismaErrorToHttp(error: unknown): HttpException | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  switch (error.code) {
    case 'P2002':
      return new ConflictException('Já existe um registo com estes dados.');
    case 'P2025':
      return new NotFoundException('Registo não encontrado.');
    case 'P2003':
      return new ConflictException(
        'Há registos ligados a este que impedem a operação.',
      );
    default:
      return null;
  }
}

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const http = host.getType() === 'http' ? prismaErrorToHttp(error) : null;
    super.catch(http ?? error, host);
  }
}
