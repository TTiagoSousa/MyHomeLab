import {
  getThreadMessages,
  ThreadMessage,
} from 'src/email-rule/google/gmail-api.client';
import {
  FullEmail,
  getFullMessage,
} from 'src/email-rule/google/gmail-message.client';
import { nodePorts } from '../workflow.types';
import { messageTargets } from './gmailAccess';
import { NodeContext } from './nodeContext';
import { replyWaitHours, resumeSendAndWait } from './runGmailMore';

jest.mock('src/email-rule/google/gmail-api.client', () => ({
  getThreadMessages: jest.fn(),
  loadLabelCache: jest.fn(),
}));
jest.mock('src/email-rule/google/gmail-message.client', () => ({
  getFullMessage: jest.fn(),
}));
jest.mock('src/connected-account/helpers/ensureFreshAccessToken', () => ({
  ensureFreshAccessToken: jest.fn(() => Promise.resolve('token')),
}));

const threadMessages = jest.mocked(getThreadMessages);
const fullMessage = jest.mocked(getFullMessage);

const context = {
  userId: 'u1',
  node: { type: 'gmail', config: { operation: 'message.sendAndWait' } },
  deps: {
    accounts: {
      findAllActiveByUser: () =>
        Promise.resolve([
          { id: 'a1', provider: 'GMAIL', emailAddress: 'eu@example.com' },
        ]),
    },
  },
} as unknown as NodeContext;

const saved = (deadline: Date) => ({
  id: 'm1',
  threadId: 't1',
  accountId: 'a1',
  to: 'cliente@example.com',
  deadline: deadline.toISOString(),
});

const message = (id: string, labelIds: string[]): ThreadMessage => ({
  id,
  labelIds,
});

describe('Enviar e esperar pela resposta', () => {
  beforeEach(() => jest.clearAllMocks());

  it('segue por "respondeu" com a primeira mensagem depois da enviada que não é dele', async () => {
    threadMessages.mockResolvedValue([
      message('m1', ['SENT']),
      message('m2', ['SENT']),
      message('m3', ['INBOX', 'UNREAD']),
    ]);
    fullMessage.mockResolvedValue({
      id: 'm3',
      threadId: 't1',
      from: 'cliente@example.com',
      subject: 'Re: Olá',
      date: 'hoje',
      text: 'Sim, pode ser.',
    } as FullEmail);
    const result = await resumeSendAndWait(
      context,
      saved(new Date(Date.now() + 3_600_000)),
      'enviado',
    );
    expect(result.port).toBe('respondeu');
    expect(result.waitUntil).toBeUndefined();
    expect(fullMessage).toHaveBeenCalledWith('token', 'm3');
    expect(result.output.reply).toMatchObject({ text: 'Sim, pode ser.' });
  });

  it('sem resposta e dentro do prazo, volta a esperar (no máximo até ao prazo)', async () => {
    threadMessages.mockResolvedValue([message('m1', ['SENT'])]);
    const deadline = new Date(Date.now() + 60_000);
    const result = await resumeSendAndWait(context, saved(deadline), 'enviado');
    expect(result.port).toBeUndefined();
    expect(result.waitUntil?.getTime()).toBe(deadline.getTime());
  });

  it('passado o prazo, segue por "semResposta"', async () => {
    threadMessages.mockResolvedValue([message('m1', ['SENT'])]);
    const result = await resumeSendAndWait(
      context,
      saved(new Date(Date.now() - 1000)),
      'enviado',
    );
    expect(result.port).toBe('semResposta');
    expect(result.output.replied).toBe(false);
  });

  it('um erro do Gmail dentro do prazo não acaba a espera', async () => {
    threadMessages.mockRejectedValue(new Error('429'));
    const result = await resumeSendAndWait(
      context,
      saved(new Date(Date.now() + 3_600_000)),
      'enviado · à espera',
    );
    expect(result.waitUntil).toBeDefined();
    expect(result.summary).toContain('429');
  });

  it('as horas de espera ficam entre 1 e 720 (por omissão 24)', () => {
    expect(replyWaitHours({})).toBe(24);
    expect(replyWaitHours({ waitHours: 0.2 })).toBe(1);
    expect(replyWaitHours({ waitHours: 5000 })).toBe(720);
  });

  it('só o "Enviar e esperar" tem as saídas "respondeu" e "semResposta"', () => {
    expect(
      nodePorts({
        type: 'gmail',
        config: { operation: 'message.sendAndWait' },
      }),
    ).toEqual(['respondeu', 'semResposta']);
    expect(
      nodePorts({ type: 'gmail', config: { operation: 'message.send' } }),
    ).toEqual(['out']);
  });
});

describe('messageTargets com conversas e rascunhos', () => {
  it('dá a conversa de cada email', () => {
    expect(
      messageTargets(
        JSON.stringify([{ id: 'm1', threadId: 't1', accountId: 'a1' }]),
        null,
        'threadId',
      ),
    ).toEqual([{ id: 't1', accountId: 'a1' }]);
  });

  it('dá o rascunho e ignora objetos sem draftId', () => {
    expect(
      messageTargets(
        JSON.stringify([
          { draftId: 'r1', id: 'm1', accountId: 'a1' },
          { id: 'm2', accountId: 'a1' },
        ]),
        null,
        'draftId',
      ),
    ).toEqual([{ id: 'r1', accountId: 'a1' }]);
  });
});
