import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { tagIcon, tagName } from './helpers/workflowTagFields';
import { WorkflowTagService } from './workflow-tag.service';

const prisma = {
  workflowTag: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(() => 'delete'),
  },
  $executeRaw: jest.fn(() => 'strip'),
  $transaction: jest.fn(() => Promise.resolve([])),
};
const service = new WorkflowTagService(prisma as unknown as PrismaService);

describe('etiquetas dos workflows', () => {
  beforeEach(() => jest.clearAllMocks());

  it('limpa o nome e só aceita nomes de ícone', () => {
    expect(tagName('  Backups   da   casa ')).toBe('Backups da casa');
    expect(tagIcon('hard-drive')).toBe('hard-drive');
    expect(tagIcon('<svg>')).toBe('tag');
    expect(tagIcon(undefined)).toBe('tag');
  });

  it('nome repetido dá 409', async () => {
    prisma.workflowTag.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'x',
      }),
    );
    await expect(
      service.create('u1', { name: 'Rede', icon: 'globe' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('apagar tira-a dos workflows na mesma transação', async () => {
    prisma.workflowTag.findFirst.mockResolvedValueOnce({ id: 't1' });
    await service.remove('u1', 't1');
    expect(prisma.$transaction).toHaveBeenCalledWith(['strip', 'delete']);
    prisma.workflowTag.findFirst.mockResolvedValueOnce(null);
    await expect(service.remove('u2', 't1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
