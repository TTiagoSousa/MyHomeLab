import { getThread, listThreadIds } from '../gmail/mailbox.client';
import { listMailThreads } from './listMailThreads';
import { mailCursor } from './mailCursor';

jest.mock('../gmail/mailbox.client', () => ({
  listThreadIds: jest.fn(),
  getThread: jest.fn(),
  listLabelsFull: jest.fn(),
}));

const listIds = listThreadIds as jest.Mock;
const thread = getThread as jest.Mock;

const account = (id: string) => ({
  id,
  email: `${id}@example.com`,
  token: () => Promise.resolve(`token-${id}`),
});

describe('listMailThreads', () => {
  beforeEach(() => {
    listIds.mockReset();
    thread.mockReset();
    thread.mockImplementation((_token: string, id: string) =>
      Promise.resolve({
        id,
        messages: [{ id, internalDate: '1000', labelIds: ['INBOX'] }],
      }),
    );
  });

  it('uma conta que falha fica no cursor para a página seguinte a tentar outra vez', async () => {
    listIds.mockImplementation((token: string) =>
      token === 'token-b'
        ? Promise.reject(new Error('Gmail 429'))
        : Promise.resolve({ ids: ['t1'], nextPageToken: null }),
    );
    const page = await listMailThreads([account('a'), account('b')], {
      labelId: 'INBOX',
    });
    expect(page.errors).toEqual([{ accountId: 'b', message: 'Gmail 429' }]);
    expect(page.items.map((item) => item.id)).toEqual(['t1']);
    const cursor = mailCursor.decode(page.cursor);
    expect(cursor).toEqual({ a: 'done', b: { token: null, skip: 0 } });
  });

  it('na página seguinte só pede a conta que falhou, na mesma posição', async () => {
    listIds.mockResolvedValue({ ids: ['t9'], nextPageToken: null });
    const cursor = mailCursor.encode({
      a: 'done',
      b: { token: 'p2', skip: 3 },
    });
    const page = await listMailThreads([account('a'), account('b')], {
      labelId: 'INBOX',
      cursor: cursor ?? undefined,
    });
    expect(listIds).toHaveBeenCalledTimes(1);
    expect(listIds).toHaveBeenCalledWith(
      'token-b',
      expect.objectContaining({ pageToken: 'p2' }),
    );
    expect(page.cursor).toBeNull();
  });
});
