import { apiMessages } from 'src/ai-credential/claudeApiClient';
import {
  NO_DIRECT,
  directNames,
  handoffContinuation,
  handoffTool,
  HandoffRequest,
} from './mixedHandoff';
import { toolApiName } from './toolApiName';
import { TOOL_CATALOG } from 'src/agent/tool-catalog';

describe('modo Misto', () => {
  it('sem MCP diretos não há nada para passar ao Claude Code', () => {
    expect(directNames(NO_DIRECT)).toEqual([]);
  });

  it('dá os nomes dos MCP que há', () => {
    const names = directNames({
      ...NO_DIRECT,
      trek: { servers: {}, allowedTools: [] },
      custom: {
        servers: {},
        allowedTools: [],
        prompt: '',
        names: new Map([['gcloud', 'Google Cloud']]),
      },
    });
    expect(names).toEqual(['TREK', 'Google Cloud']);
  });

  it('a ferramenta só marca o pedido', async () => {
    const asked: HandoffRequest[] = [];
    const tool = handoffTool(['TREK'], asked);
    await tool.handler({ mcp: 'TREK', reason: 'as viagens' });
    expect(asked).toEqual([{ mcp: 'TREK', reason: 'as viagens' }]);
    expect(handoffContinuation(asked[0], ['Jarvis: a ler emails'])).toContain(
      'a ler emails',
    );
  });
});

describe('apiMessages', () => {
  it('junta as notas do sistema à mensagem dele e começa por ele', () => {
    const result = apiMessages([
      { role: 'assistant', content: 'olá' },
      { role: 'user', content: 'pedido' },
      { role: 'system', content: 'nota' } as never,
    ]);
    expect(result[0].role).toBe('user');
    expect(result).toHaveLength(3);
    expect(JSON.stringify(result[2].content)).toContain('[Nota do MyHomeLab]');
  });
});

describe('toolApiName', () => {
  it('diz a API da app de uma ferramenta e nada nas do MyHomeLab', () => {
    const ha = TOOL_CATALOG.find((entry) => entry.set === 'homeAssistant');
    const docs = TOOL_CATALOG.find((entry) => entry.set === 'docs');
    expect(toolApiName(ha!.name)).toBe('Home Assistant');
    expect(toolApiName(docs!.name)).toBeNull();
    expect(toolApiName('mcp__trek__list_trips')).toBeNull();
  });
});
