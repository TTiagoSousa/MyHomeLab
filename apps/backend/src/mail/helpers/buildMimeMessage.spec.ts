import { buildMimeMessage } from './buildMimeMessage';

const decodePart = (mime: string, type: string) => {
  const start = mime.indexOf(`Content-Type: ${type}`);
  const body = mime.slice(start).split('\r\n\r\n')[1].split('\r\n--')[0];
  return Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8');
};

const base = {
  from: 'eu@example.com',
  to: 'Ana Silva <ana@example.com>',
  subject: 'Olá',
  text: 'Linha 1\nLinha <2>',
  date: new Date('2026-12-17T10:00:00Z'),
  messageId: '<id@example.com>',
};

describe('buildMimeMessage', () => {
  it('põe os cabeçalhos e o texto em text/plain e text/html', () => {
    const mime = buildMimeMessage(base).toString('utf8');
    expect(mime).toContain('From: eu@example.com');
    expect(mime).toContain('To: "Ana Silva" <ana@example.com>');
    expect(mime).toContain('Message-ID: <id@example.com>');
    expect(mime).toContain('Content-Type: multipart/alternative');
    expect(mime).not.toContain('multipart/mixed');
    expect(decodePart(mime, 'text/plain')).toBe('Linha 1\nLinha <2>');
    expect(decodePart(mime, 'text/html')).toContain(
      'Linha 1<br>Linha &lt;2&gt;',
    );
  });

  it('codifica o assunto e os nomes com acentos (RFC 2047)', () => {
    const mime = buildMimeMessage({
      ...base,
      to: 'João Ção <joao@example.com>, b@example.com',
      subject: 'Reunião às 15h',
    }).toString('utf8');
    const subject = /Subject: =\?UTF-8\?B\?([^?]+)\?=/.exec(mime);
    expect(Buffer.from(subject![1], 'base64').toString('utf8')).toBe(
      'Reunião às 15h',
    );
    expect(mime).toMatch(
      /To: =\?UTF-8\?B\?[^?]+\?= <joao@example.com>, b@example.com/,
    );
  });

  it('não deixa uma quebra de linha criar cabeçalhos', () => {
    const mime = buildMimeMessage({
      ...base,
      to: 'a@example.com\r\nBcc: espiao@example.com',
      subject: 'x\r\nBcc: espiao@example.com',
    }).toString('utf8');
    expect(mime).not.toMatch(/\r\nBcc:/);
  });

  it('responde na conversa com In-Reply-To e References, e põe Cc e Bcc', () => {
    const mime = buildMimeMessage({
      ...base,
      cc: 'c@example.com',
      bcc: 'd@example.com',
      inReplyTo: '<orig@example.com>',
      references: '<a@example.com> <orig@example.com>',
    }).toString('utf8');
    expect(mime).toContain('Cc: c@example.com');
    expect(mime).toContain('Bcc: d@example.com');
    expect(mime).toContain('In-Reply-To: <orig@example.com>');
    expect(mime).toContain('References: <a@example.com> <orig@example.com>');
  });

  it('com anexos usa multipart/mixed e o nome com acentos em RFC 2231', () => {
    const mime = buildMimeMessage({
      ...base,
      files: [
        {
          filename: 'relatório.pdf',
          mimeType: 'application/pdf',
          data: Buffer.from('%PDF-1.4'),
        },
        { filename: 'a.txt', mimeType: 'text/plain', data: Buffer.from('oi') },
      ],
    }).toString('utf8');
    expect(mime).toContain('Content-Type: multipart/mixed');
    expect(mime).toContain("filename*=UTF-8''relat%C3%B3rio.pdf");
    expect(mime).toContain('filename="a.txt"');
    expect(mime).toContain(Buffer.from('%PDF-1.4').toString('base64'));
  });
});
