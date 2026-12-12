import { NotFoundException } from '@nestjs/common';
import { ChatApprovalService } from './chat-approval.service';

const pendingRow = {
  id: 'a1',
  userId: 'u1',
  status: 'PENDING',
  kind: 'TOOL_RUN',
};

const prismaWith = (claimedCount: number) => ({
  chatApproval: {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(pendingRow),
    updateMany: jest.fn().mockResolvedValue({ count: claimedCount }),
    findUniqueOrThrow: jest
      .fn()
      .mockResolvedValue({ ...pendingRow, status: 'REJECTED' }),
    update: jest.fn(),
  },
});

const serviceWith = (prisma: ReturnType<typeof prismaWith>) =>
  new ChatApprovalService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
  );

describe('ChatApprovalService.reject', () => {
  it('recusa só se ainda estiver por decidir', async () => {
    const prisma = prismaWith(1);
    const row = await serviceWith(prisma).reject('u1', 'a1');
    expect(row.status).toBe('REJECTED');
    expect(prisma.chatApproval.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'a1', status: 'PENDING' } }),
    );
    expect(prisma.chatApproval.update).not.toHaveBeenCalled();
  });

  it('falha quando um "Sim" ao mesmo tempo já a decidiu', async () => {
    const prisma = prismaWith(0);
    await expect(serviceWith(prisma).reject('u1', 'a1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.chatApproval.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
