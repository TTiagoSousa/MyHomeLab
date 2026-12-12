import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from 'src/generated/prisma/client/client';
import { prismaErrorToHttp } from './prismaException.filter';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('falhou', {
    code,
    clientVersion: 'test',
  });

describe('prismaErrorToHttp', () => {
  it('duplicado (P2002) dá 409', () => {
    expect(prismaErrorToHttp(prismaError('P2002'))).toBeInstanceOf(
      ConflictException,
    );
  });

  it('registo em falta (P2025) dá 404', () => {
    expect(prismaErrorToHttp(prismaError('P2025'))).toBeInstanceOf(
      NotFoundException,
    );
  });

  it('registo ainda ligado (P2003) dá 409', () => {
    expect(prismaErrorToHttp(prismaError('P2003'))).toBeInstanceOf(
      ConflictException,
    );
  });

  it('outros códigos e outros erros seguem como estão', () => {
    expect(prismaErrorToHttp(prismaError('P1001'))).toBeNull();
    expect(prismaErrorToHttp(new Error('x'))).toBeNull();
  });
});
