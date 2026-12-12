import { NotificationKind } from 'src/generated/prisma/client/client';
import { findConnectedAccount } from 'src/connected-account/helpers/findConnectedAccount';
import { createEmailRule } from 'src/email-rule/helpers/createEmailRule';
import { requestRuleProposals } from './helpers/requestRuleProposals';
import {
  EmailRuleProposalService,
  proposalsNoticeText,
} from './email-rule-proposal.service';

jest.mock('src/connected-account/helpers/findConnectedAccount');
jest.mock('src/connected-account/helpers/ensureFreshAccessToken', () => ({
  ensureFreshAccessToken: jest.fn().mockResolvedValue('token'),
}));
jest.mock('src/email-rule/helpers/findAllEmailRules', () => ({
  findAllEmailRules: jest.fn().mockResolvedValue([]),
}));
jest.mock('src/email-rule/helpers/createEmailRule');
jest.mock('./helpers/collectUnlabeledSenders', () => ({
  collectUnlabeledSenders: jest.fn().mockResolvedValue({ unlabeled: 12 }),
}));
jest.mock('./helpers/requestRuleProposals');

const account = {
  id: 'acc-1',
  userId: 'user-1',
  provider: 'GMAIL',
  emailAddress: 'eu@example.com',
};

/** Uma base de dados em memória com as propostas da conta. */
function setup() {
  const rows: Record<string, unknown>[] = [];
  const emailRuleProposal = {
    findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(
        rows.filter(
          (row) =>
            (!where.status || row.status === where.status) &&
            (!where.id ||
              (where.id as { in: string[] }).in.includes(row.id as string)),
        ),
      ),
    ),
    findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(
        rows.find((row) => row.id === where.id && row.status === where.status),
      ),
    ),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
      const row = {
        ...data,
        id: `p-${rows.length + 1}`,
        status: 'PENDING',
        createdAt: new Date(),
      };
      rows.push(row);
      return Promise.resolve(row);
    }),
    updateMany: jest.fn(
      ({
        where,
        data,
      }: {
        where: { id: string; status: string };
        data: object;
      }) => {
        const row = rows.find(
          (item) => item.id === where.id && item.status === where.status,
        );
        if (row) Object.assign(row, data);
        return Promise.resolve({ count: row ? 1 : 0 });
      },
    ),
    update: jest.fn(
      ({ where, data }: { where: { id: string }; data: object }) => {
        const row = rows.find((item) => item.id === where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    ),
  };
  const notifications = {
    openUserSubject: jest.fn().mockResolvedValue(undefined),
    resolveUserSubject: jest.fn().mockResolvedValue(undefined),
  };
  const service = new EmailRuleProposalService(
    { emailRuleProposal } as never,
    { update: jest.fn() } as never,
    {} as never,
    { getClient: jest.fn().mockResolvedValue({}) } as never,
    {
      trackOwner: (_u: string, _t: string, _a: string, work: () => unknown) =>
        work(),
    } as never,
    notifications as never,
  );
  return { rows, notifications, service };
}

const create = (name: unknown) => ({
  action: 'create',
  rule: { name },
  reason: 'Vários emails deste remetente',
});

describe('EmailRuleProposalService (modo do cron job)', () => {
  beforeEach(() => {
    jest.mocked(findConnectedAccount).mockResolvedValue(account as never);
    jest.mocked(createEmailRule).mockResolvedValue({ id: 'rule-1' } as never);
    jest.mocked(requestRuleProposals).mockResolvedValue({
      changes: [create('Faturas'), create('Newsletters')],
      comment: null,
    } as never);
  });
  afterEach(() => jest.clearAllMocks());

  it('"esperar que eu aceite": as novas ficam pendentes e abre-se o aviso', async () => {
    const { rows, notifications, service } = setup();
    const result = await service.analyzeNow('user-1', 'acc-1');
    expect(result).toMatchObject({ created: 2, implemented: 0 });
    expect(createEmailRule).not.toHaveBeenCalled();
    expect(rows.every((row) => row.status === 'PENDING')).toBe(true);
    expect(notifications.openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'email-rule-proposals:acc-1',
        kind: NotificationKind.AGENT_NOTICE,
      }),
    );
  });

  it('"implantar sozinho": as novas passam a regra, avisa-se e o pedido fecha-se', async () => {
    const { rows, notifications, service } = setup();
    const result = await service.analyzeNow('user-1', 'acc-1', {
      autoImplement: true,
    });
    expect(result).toMatchObject({ created: 2, implemented: 2 });
    expect(createEmailRule).toHaveBeenCalledTimes(2);
    expect(rows.every((row) => row.status === 'IMPLEMENTED')).toBe(true);
    expect(notifications.openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'email-rule-proposals-done:acc-1',
        message: expect.stringContaining('Faturas, Newsletters') as string,
      }),
    );
    expect(notifications.resolveUserSubject).toHaveBeenCalledWith(
      'user-1',
      'email-rule-proposals:acc-1',
      NotificationKind.AGENT_NOTICE,
    );
  });

  it('"implantar sozinho": a que falha fica pendente e à espera dele', async () => {
    const { rows, notifications, service } = setup();
    jest
      .mocked(createEmailRule)
      .mockRejectedValueOnce(new Error('padrão inseguro'))
      .mockResolvedValue({ id: 'rule-2' } as never);
    const result = await service.analyzeNow('user-1', 'acc-1', {
      autoImplement: true,
    });
    expect(result.implemented).toBe(1);
    expect(rows.map((row) => row.status)).toEqual(['PENDING', 'IMPLEMENTED']);
    expect(notifications.openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'email-rule-proposals:acc-1' }),
    );
  });

  it('recusar a última pendente fecha o aviso', async () => {
    const { notifications, service } = setup();
    await service.analyzeNow('user-1', 'acc-1');
    await service.dismiss('user-1', 'acc-1', 'p-1');
    expect(notifications.resolveUserSubject).not.toHaveBeenCalled();
    await service.dismiss('user-1', 'acc-1', 'p-2');
    expect(notifications.resolveUserSubject).toHaveBeenLastCalledWith(
      'user-1',
      'email-rule-proposals:acc-1',
      NotificationKind.AGENT_NOTICE,
    );
  });
});

describe('proposalsNoticeText', () => {
  it('lista as pendentes com o motivo', () => {
    expect(
      proposalsNoticeText([{ rule: { name: 'Faturas' }, reason: 'Muitas' }]),
    ).toBe(
      'Há 1 regra proposta à espera que a aceites ou recuses:\n• Faturas — Muitas',
    );
  });
});
