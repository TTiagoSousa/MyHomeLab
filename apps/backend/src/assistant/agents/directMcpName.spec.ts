import { directMcpName } from './directMcpName';

describe('directMcpName', () => {
  it('dá o nome do MCP direto que está a ser usado', () => {
    expect(
      directMcpName(
        'mcp__trivago__trivago-accommodation-search',
        'no Trivago: trivago-accommodation-search',
      ),
    ).toBe('Trivago');
    expect(
      directMcpName('mcp__gmail_1__search', 'no Gmail (a@example.com): search'),
    ).toBe('Gmail');
  });

  it('as ferramentas do MyHomeLab e as delegações não contam', () => {
    expect(
      directMcpName('mcp__myhomelab__docs_search', 'no Gmail: x'),
    ).toBeNull();
    expect(directMcpName('docs_search', 'a ler os documentos')).toBeNull();
    expect(
      directMcpName('mcp__kiwi__search-flight', 'a usar mcp__kiwi__x'),
    ).toBeNull();
  });
});
