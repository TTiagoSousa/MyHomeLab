import { buildBatchBody, parseBatchResponse } from './mailbox-sync.client';

describe('pedidos em lote do Gmail', () => {
  it('monta um GET por mensagem com o seu Content-ID', () => {
    const body = buildBatchBody('b', ['/a', '/b']);
    expect(body).toContain('Content-ID: <item0>\r\n\r\nGET /a\r\n');
    expect(body).toContain('Content-ID: <item1>\r\n\r\nGET /b\r\n');
    expect(body.endsWith('--b--')).toBe(true);
  });

  it('lê o estado e o JSON de cada parte da resposta', () => {
    const text = [
      '--batch_x',
      'Content-Type: application/http',
      'Content-ID: <response-item1>',
      '',
      'HTTP/1.1 404 Not Found',
      'Content-Type: application/json',
      '',
      '{"error":{"code":404}}',
      '--batch_x',
      'Content-Type: application/http',
      'Content-ID: <response-item0>',
      '',
      'HTTP/1.1 200 OK',
      'Content-Type: application/json; charset=UTF-8',
      '',
      '{"id":"m1","payload":{"parts":[{"body":{}}]}}',
      '--batch_x--',
    ].join('\r\n');
    const parts = parseBatchResponse('multipart/mixed; boundary=batch_x', text);
    expect(parts).toEqual([
      { contentId: 'item1', status: 404, body: '{"error":{"code":404}}' },
      {
        contentId: 'item0',
        status: 200,
        body: '{"id":"m1","payload":{"parts":[{"body":{}}]}}',
      },
    ]);
  });
});
