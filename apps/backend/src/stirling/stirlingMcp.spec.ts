import { mcpFile, mcpFileId } from './stirling.client';
import { mcpResultName } from 'src/assistant/tools/stirlingTools';

const pdf = Buffer.from('%PDF-1.7 exemplo de um pdf pequeno para o teste');

describe('as respostas do MCP do Stirling', () => {
  it('lê o fileId do structuredContent, de um JSON em texto ou do stirling://file/', () => {
    expect(mcpFileId({ structuredContent: { fileId: 'abc-1' } })).toBe('abc-1');
    expect(
      mcpFileId({ content: [{ type: 'text', text: '{"fileId":"abc-2"}' }] }),
    ).toBe('abc-2');
    expect(
      mcpFileId({
        content: [
          {
            type: 'resource',
            resource: {
              uri: 'stirling://file/abc-3',
              mimeType: 'application/pdf',
            },
          },
        ],
      }),
    ).toBe('abc-3');
    expect(
      mcpFileId({
        content: [{ type: 'text', text: 'Uploaded. fileId: abc-4' }],
      }),
    ).toBe('abc-4');
    expect(mcpFileId({ content: [{ type: 'text', text: 'nada' }] })).toBeNull();
  });

  it('lê o ficheiro de um resource com blob ou de base64 num JSON', () => {
    const fromResource = mcpFile(
      {
        content: [
          {
            type: 'resource',
            resource: {
              uri: 'stirling://file/x',
              mimeType: 'application/pdf',
              blob: pdf.toString('base64'),
            },
          },
        ],
      },
      'x',
    );
    expect(fromResource?.data.equals(pdf)).toBe(true);
    expect(fromResource?.name).toBe('x.pdf');

    const fromJson = mcpFile(
      {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              fileName: 'final.pdf',
              mimeType: 'application/pdf',
              base64: pdf.toString('base64'),
            }),
          },
        ],
      },
      'y',
    );
    expect(fromJson?.name).toBe('final.pdf');
    expect(fromJson?.data.equals(pdf)).toBe(true);
    expect(
      mcpFile({ content: [{ type: 'text', text: 'grande demais' }] }, 'z'),
    ).toBeNull();
  });
});

describe('o nome do resultado do MCP', () => {
  it('fica com o nome do original e a extensão .pdf', () => {
    expect(mcpResultName('d3ca0bab', pdf, undefined, 'contrato.pdf')).toBe(
      'contrato.pdf',
    );
    expect(mcpResultName('d3ca0bab', pdf)).toBe('d3ca0bab.pdf');
    expect(mcpResultName('x', pdf, 'final')).toBe('final.pdf');
    expect(mcpResultName('x', pdf, undefined, 'scan.jpg')).toBe('scan.pdf');
    expect(mcpResultName('x.zip', Buffer.from('PK'))).toBe('x.zip');
  });
});
