/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await */
import { pollGmailTrigger } from './pollGmailTrigger';
import {
  getMessageSnippet,
  listMessageRefs,
} from 'src/email-rule/google/gmail-api.client';

jest.mock('src/email-rule/google/gmail-api.client', () => ({
  listMessageRefs: jest.fn(),
  getMessageSnippet: jest.fn(),
}));
jest.mock('../nodes/gmailAccess', () => ({
  gmailAccounts: jest.fn(async () => [{ id: 'acc1', email: 'eu@example.com' }]),
  tokenCache: () => async () => 'token',
}));

const listRefs = listMessageRefs as jest.Mock;
const snippet = getMessageSnippet as jest.Mock;

/** Os ids do Gmail vêm do mais recente para o mais antigo. */
const refs = (...ids: string[]) =>
  ids.map((id) => ({ id, threadId: `t-${id}` }));

const trigger = (config: Record<string, unknown> = {}) =>
  ({
    id: 'quando',
    type: 'trigger',
    name: 'Quando',
    note: '',
    x: 0,
    y: 0,
    config: { mode: 'gmail', ...config },
  }) as any;

beforeEach(() => {
  listRefs.mockReset();
  snippet.mockReset();
  snippet.mockImplementation(async (_token: string, id: string) => ({
    subject: `Assunto ${id}`,
  }));
});

describe('gatilho "Email novo"', () => {
  it('na primeira volta só marca o que já lá está (não dispara pelo passado)', async () => {
    listRefs.mockResolvedValue(refs('c', 'b', 'a'));
    const { emails, state } = await pollGmailTrigger(
      {} as any,
      'u1',
      trigger(),
      {},
    );
    expect(emails).toHaveLength(0);
    expect(state.acc1.sort()).toEqual(['a', 'b', 'c']);
  });

  it('depois dá só os novos, do mais antigo para o mais recente, e ignora os da própria conta', async () => {
    listRefs.mockResolvedValue(refs('e', 'd', 'c', 'b', 'a'));
    const { emails, state } = await pollGmailTrigger(
      {} as any,
      'u1',
      trigger({ query: 'from:banco' }),
      { acc1: ['a', 'b', 'c'] },
    );
    expect(emails.map((email) => email.id)).toEqual(['d', 'e']);
    expect(emails[0]).toMatchObject({
      accountId: 'acc1',
      account: 'eu@example.com',
      subject: 'Assunto d',
    });
    expect(state.acc1).toEqual(expect.arrayContaining(['d', 'e']));
    expect(listRefs.mock.calls[0][1]).toBe('from:banco -from:me newer_than:2d');
  });

  it('numa volta trata no máximo 10; os outros ficam por ver para a seguinte', async () => {
    const ids = Array.from({ length: 15 }, (_, index) => `m${index}`);
    listRefs.mockResolvedValue(refs(...[...ids].reverse()));
    const { emails, state } = await pollGmailTrigger(
      {} as any,
      'u1',
      trigger(),
      { acc1: [] },
    );
    expect(emails).toHaveLength(10);
    expect(emails[0].id).toBe('m0');
    expect(state.acc1).not.toContain('m14');
  });

  it('guarda no máximo 600 ids por conta', async () => {
    const seen = Array.from({ length: 600 }, (_, index) => `old${index}`);
    listRefs.mockResolvedValue(refs('novo'));
    const { state } = await pollGmailTrigger({} as any, 'u1', trigger(), {
      acc1: seen,
    });
    expect(state.acc1).toHaveLength(600);
    expect(state.acc1[599]).toBe('novo');
    expect(state.acc1).not.toContain('old0');
  });
});
