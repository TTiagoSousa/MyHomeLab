import {
  googleMcpAction,
  googleMcpPrompt,
  googleServerName,
  mcpFirstTools,
} from './googleMcpDirect';

describe('googleServerName', () => {
  it('usa o prefixo e a parte do email antes do @, só com letras, números e _', () => {
    const taken = new Set<string>();
    expect(
      googleServerName('drive', 'Maria.Silva+work@example.com', taken),
    ).toBe('drive_maria_silva_work');
  });

  it('corta nomes compridos e não repete nomes', () => {
    const taken = new Set<string>();
    const first = googleServerName(
      'drive',
      'a.very.long.local.part.name@example.com',
      taken,
    );
    const second = googleServerName(
      'drive',
      'a.very.long.local.part.other@example.org',
      taken,
    );
    expect(first).toBe('drive_a_very_long_local');
    expect(second).toBe('drive_a_very_long_local_2');
    expect(
      `mcp__${second}__get_shared_drive_metadata`.length,
    ).toBeLessThanOrEqual(64);
  });

  it('sem email fica só o prefixo', () => {
    expect(googleServerName('gmail', null, new Set())).toBe('gmail');
  });
});

describe('googleMcpPrompt', () => {
  it('lista cada conta com a sua ligação e marca as só de leitura', () => {
    const text = googleMcpPrompt([
      {
        key: 'gmail',
        server: 'gmail_a',
        email: 'a@example.com',
        readOnly: false,
      },
      {
        key: 'drive',
        server: 'drive_a',
        email: 'a@example.com',
        readOnly: true,
      },
      {
        key: 'drive',
        server: 'drive_b',
        email: 'b@example.com',
        readOnly: false,
      },
    ]);
    expect(text).toContain('- a@example.com: mcp__gmail_a__<nome>');
    expect(text).toContain(
      '- a@example.com: mcp__drive_a__<nome> (ex.: mcp__drive_a__search_files) — só ler',
    );
    expect(text).toContain(
      '- b@example.com: mcp__drive_b__<nome> (ex.: mcp__drive_b__search_files)\n',
    );
  });

  it('sem contas de uma app não fala dela', () => {
    const text = googleMcpPrompt([
      {
        key: 'drive',
        server: 'drive_b',
        email: 'b@example.com',
        readOnly: false,
      },
    ]);
    expect(text).not.toContain('O Gmail');
    expect(text).not.toContain('O Google Sheets');
  });
});

describe('googleMcpPrompt — Sheets e Docs', () => {
  it('o Sheets e o Docs só leem: mudar é pelas do MyHomeLab', () => {
    const text = googleMcpPrompt([
      {
        key: 'sheets',
        server: 'sheets_a',
        email: 'a@example.com',
        readOnly: false,
      },
      { key: 'docs', server: 'docs_a', email: 'a@example.com', readOnly: true },
    ]);
    expect(text).toContain(
      '- a@example.com: mcp__sheets_a__<nome> (ex.: mcp__sheets_a__get_values)',
    );
    expect(text).toContain('drive_sheet_update');
    expect(text).not.toContain('deleteSheet');
    expect(text).toContain('mcp__docs_a__read_doc) — só ler');
  });
});

describe('mcpFirstTools', () => {
  const calls: unknown[] = [];
  const tool = {
    name: 'drive_sheet_format',
    description: '',
    inputSchema: {
      type: 'object' as const,
      properties: { file: { type: 'string' } },
    },
    handler: (input: unknown) => {
      calls.push(input);
      return Promise.resolve('feito');
    },
  };
  const accounts = [
    {
      key: 'sheets',
      server: 'sheets_a',
      email: 'a@example.com',
      readOnly: false,
    },
  ];

  it('recusa a conta com MCP e diz qual a ferramenta do MCP', async () => {
    const [wrapped] = mcpFirstTools([tool], accounts);
    expect(wrapped.inputSchema.properties).toHaveProperty('mcpError');
    expect(
      await wrapped.handler({ file: 'x', accountEmail: 'A@example.com' }),
    ).toContain('mcp__sheets_a__ + update_spreadsheet');
    expect(await wrapped.handler({ file: 'x' })).toContain('mcp__sheets_a__');
    expect(calls).toHaveLength(0);
  });

  it('corre com mcpError (sem o passar à ferramenta) e nas contas sem MCP', async () => {
    const [wrapped] = mcpFirstTools([tool], accounts);
    expect(await wrapped.handler({ file: 'x', mcpError: 'falhou: 503' })).toBe(
      'feito',
    );
    expect(
      await wrapped.handler({ file: 'y', accountEmail: 'b@example.com' }),
    ).toBe('feito');
    expect(calls).toEqual([
      { file: 'x' },
      { file: 'y', accountEmail: 'b@example.com' },
    ]);
  });

  it('uma escrita não recusa a conta cujo MCP só lê', async () => {
    const [wrapped] = mcpFirstTools(
      [tool],
      [{ ...accounts[0], readOnly: true }],
    );
    expect(
      await wrapped.handler({ file: 'z', accountEmail: 'a@example.com' }),
    ).toBe('feito');
  });

  it('não mexe nas ferramentas sem MCP equivalente ligado', () => {
    expect(mcpFirstTools([tool], [])[0]).toBe(tool);
    expect(googleMcpAction('mcp__sheets_a__update_spreadsheet', accounts)).toBe(
      'no Google Sheets (a@example.com): update_spreadsheet',
    );
  });
});
