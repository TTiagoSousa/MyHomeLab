import { McpServer } from 'src/generated/prisma/client/client';
import { isReservedMcpKey, mcpKeyOf } from 'src/mcp-server/mcpServer.constants';
import { customMcpAction, customMcpDirect } from './customMcpDirect';

jest.mock('src/utils/crypto/token-cipher', () => ({
  decryptToken: (value: string) => `claro:${value}`,
}));

jest.mock('src/mcp-server/helpers/mcpEnv', () => ({
  decodeMcpEnv: (value: string | null) =>
    value ? { CLOUDSDK_CORE_PROJECT: 'demo' } : {},
}));

const server = (patch: Partial<McpServer>): McpServer =>
  ({
    id: 's',
    key: 'kiwi',
    name: 'Kiwi.com',
    url: 'https://mcp.example.com',
    transport: 'HTTP',
    command: '',
    args: [],
    env: null,
    secret: null,
    builtin: 'kiwi',
    enabled: true,
    instructions: 'Voos.',
    agentKeys: ['travel'],
    allowedTools: ['search-flight'],
    tools: [
      { name: 'search-flight', description: '', readOnly: true },
      { name: 'book', description: '', readOnly: false },
    ],
    ...patch,
  }) as McpServer;

describe('MCP do MyHomeLab nos agentes', () => {
  it('um MCP local vai como programa, com as variáveis dele', () => {
    const direct = customMcpDirect(
      [
        server({
          key: 'gcloud',
          transport: 'STDIO',
          url: '',
          command: 'npx',
          args: ['-y', '@google-cloud/gcloud-mcp'],
          env: 'cifrado',
        }),
      ],
      'travel',
      'chat',
    )!;
    expect(direct.servers.gcloud).toEqual({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@google-cloud/gcloud-mcp'],
      env: { CLOUDSDK_CORE_PROJECT: 'demo' },
    });
  });

  it('só os agentes escolhidos, só as ferramentas marcadas', () => {
    expect(customMcpDirect([server({})], 'infra', 'chat')).toBeNull();
    expect(
      customMcpDirect([server({ enabled: false })], 'travel', 'chat'),
    ).toBeNull();
    const direct = customMcpDirect([server({})], 'travel', 'chat')!;
    expect(direct.allowedTools).toEqual(['mcp__kiwi__search-flight']);
    expect(direct.prompt).toContain('Kiwi.com (mcp__kiwi__<nome>): Voos.');
    expect(direct.prompt).toContain('Não compres, reserves nem pagues');
    expect(direct.prompt).toContain('usa todos os que servirem');
  });

  it('num disparo só as marcadas que leem; a chave vai como Bearer', () => {
    const custom = server({
      key: 'meu',
      builtin: null,
      secret: 'cifrada',
      allowedTools: ['search-flight', 'book'],
    });
    expect(customMcpDirect([custom], 'travel', 'chat')!.allowedTools).toEqual([
      'mcp__meu__search-flight',
      'mcp__meu__book',
    ]);
    const unattended = customMcpDirect([custom], 'travel', 'schedule')!;
    expect(unattended.allowedTools).toEqual(['mcp__meu__search-flight']);
    expect(unattended.servers.meu).toMatchObject({
      headers: { Authorization: 'Bearer claro:cifrada' },
    });
  });

  it('a atividade diz onde está', () => {
    const direct = customMcpDirect([server({})], 'travel', 'chat');
    expect(customMcpAction('mcp__kiwi__search-flight', direct)).toBe(
      'no Kiwi.com: search-flight',
    );
    expect(customMcpAction('mcp__trek__list_trips', direct)).toBeNull();
  });

  it('o nome no Claude Code não pisa os das apps', () => {
    expect(mcpKeyOf('Kiwi.com')).toBe('kiwi_com');
    expect(mcpKeyOf('Aviões & Hotéis')).toBe('avioes_hoteis');
    expect(isReservedMcpKey('trek')).toBe(true);
    expect(isReservedMcpKey('gmail_extra')).toBe(true);
    expect(isReservedMcpKey('kiwi')).toBe(false);
  });
});
