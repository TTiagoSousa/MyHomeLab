import { sameOrigin } from './sameOrigin';

describe('sameOrigin', () => {
  it('o mesmo host com outro caminho é o mesmo sítio', () => {
    expect(
      sameOrigin('https://mcp.example.com/a', 'https://MCP.example.com/b'),
    ).toBe(true);
  });

  it('outro host, outra porta ou outro protocolo não', () => {
    expect(sameOrigin('https://a.example.com/', 'https://b.example.com/')).toBe(
      false,
    );
    expect(
      sameOrigin('https://a.example.com/', 'https://a.example.com:8443/'),
    ).toBe(false);
    expect(sameOrigin('https://a.example.com/', 'http://a.example.com/')).toBe(
      false,
    );
    expect(sameOrigin('não é url', 'https://a.example.com/')).toBe(false);
  });
});
