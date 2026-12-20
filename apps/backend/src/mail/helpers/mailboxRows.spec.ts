import { buildMailboxThread, MailboxThreadSource } from './mailboxRows';

const message = (
  id: string,
  minute: number,
  labelIds: string[],
  extra: Partial<MailboxThreadSource> = {},
): MailboxThreadSource => ({
  id,
  labelIds,
  date: new Date(Date.UTC(2026, 0, 1, 10, minute)),
  from: `Pessoa ${id} <${id}@example.com>`,
  to: 'eu@example.com',
  subject: `Assunto ${id}`,
  snippet: `Excerto ${id}`,
  attachments: [],
  ...extra,
});

describe('buildMailboxThread', () => {
  it('usa o assunto da primeira e o resto da última, e junta as etiquetas', () => {
    const row = buildMailboxThread('acc', 't1', [
      message('b', 5, ['INBOX', 'UNREAD']),
      message('a', 1, ['INBOX', 'STARRED'], {
        attachments: [
          {
            attachmentId: 'x',
            filename: 'f.pdf',
            mimeType: 'application/pdf',
            size: 1,
          },
        ],
      }),
    ]);
    expect(row).toMatchObject({
      subject: 'Assunto a',
      from: 'Pessoa b',
      fromEmail: 'b@example.com',
      snippet: 'Excerto b',
      unread: true,
      starred: true,
      hasAttachments: true,
      live: true,
      messageCount: 2,
    });
    expect(row?.labelIds.sort()).toEqual(['INBOX', 'STARRED', 'UNREAD']);
  });

  it('as mensagens no lixo só contam para o lixo', () => {
    const row = buildMailboxThread('acc', 't1', [
      message('a', 1, ['INBOX']),
      message('b', 5, ['TRASH', 'UNREAD']),
    ]);
    expect(row).toMatchObject({
      unread: false,
      live: true,
      messageCount: 1,
      snippet: 'Excerto a',
    });
    expect(row?.labelIds.sort()).toEqual(['INBOX', 'TRASH']);
    const trashed = buildMailboxThread('acc', 't2', [
      message('c', 1, ['TRASH']),
    ]);
    expect(trashed).toMatchObject({ live: false, labelIds: ['TRASH'] });
  });

  it('sem mensagens não há conversa', () => {
    expect(buildMailboxThread('acc', 't1', [])).toBeNull();
  });
});
