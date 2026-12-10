import { ASSISTANT_PERMISSION_AREAS } from '@myhomelab/shared';
import { TOOL_CATALOG } from '../tool-catalog';
import {
  guardTools,
  isWriteTool,
  toolRequirements,
} from './assistantToolPermissions';

describe('permissões das ferramentas', () => {
  it('toda a ferramenta de escrita do catálogo conta como escrita', () => {
    const missing = TOOL_CATALOG.filter(
      (entry) => entry.access === 'write' && !isWriteTool(entry.name),
    );
    expect(missing).toEqual([]);
  });

  it('a área de cada ferramenta existe e o acesso bate com o catálogo', () => {
    const areas = new Set(ASSISTANT_PERMISSION_AREAS.map((area) => area.key));
    for (const entry of TOOL_CATALOG) {
      for (const [area, access] of toolRequirements(entry.name, {})) {
        expect(areas.has(area)).toBe(true);
        if (access === 'write') expect(entry.access).toBe('write');
      }
    }
  });

  it('toda a ferramenta do catálogo tem uma área nas Permissões', () => {
    const withoutArea = TOOL_CATALOG.filter(
      (entry) =>
        !entry.name.startsWith('health_') &&
        entry.name !== 'approval_decide' &&
        !toolRequirements(entry.name, {}).length,
    ).map((entry) => entry.name);
    expect(withoutArea).toEqual([]);
  });

  it('os workflows têm área própria', () => {
    expect(toolRequirements('workflow_list', {})).toEqual([
      ['workflows', 'read'],
    ]);
    expect(toolRequirements('workflow_run', {})).toEqual([
      ['workflows', 'write'],
    ]);
    expect(toolRequirements('share_email_attachment', {})).toEqual([
      ['email', 'read'],
    ]);
  });

  it('no chat, apagar fica num cartão e só corre quando ele aprova', async () => {
    let ran = 0;
    let run: (() => Promise<string>) | null = null;
    const [tool] = guardTools(
      [
        {
          name: 'pve_delete_snapshot',
          description: '',
          inputSchema: { type: 'object', properties: {} },
          handler: () => {
            ran++;
            return Promise.resolve('apagado');
          },
        },
      ],
      [],
      undefined,
      'chat',
      {
        userId: 'u1',
        conversationId: 'c1',
        turnId: 't1',
        approvals: {
          proposeToolRun: (_u, _a, _t, _i, _s, _c, later) => {
            run = later;
            return Promise.resolve('cartão');
          },
          runsWithoutAsking: () => Promise.resolve(false),
          runTrusted: () => Promise.resolve('não devia'),
        },
      },
    );
    expect(await tool.handler({ vmid: 105 })).toBe('cartão');
    expect(ran).toBe(0);
    expect(await run!()).toBe('apagado');
    expect(ran).toBe(1);
  });

  it('no modo Auto, um comando corre logo e fica registado', async () => {
    let ran = 0;
    const [tool] = guardTools(
      [
        {
          name: 'server_run_command',
          description: '',
          inputSchema: { type: 'object', properties: {} },
          handler: () => {
            ran++;
            return Promise.resolve('montado');
          },
        },
      ],
      [],
      undefined,
      'chat',
      {
        userId: 'u1',
        conversationId: 'c1',
        turnId: 't1',
        approvals: {
          proposeToolRun: () => Promise.resolve('cartão'),
          runsWithoutAsking: () => Promise.resolve(true),
          runTrusted: (_u, _a, _t, _s, _c, now) => now(),
        },
      },
    );
    expect(await tool.handler({ command: 'mount /mnt/pbs-usb' })).toBe(
      'montado',
    );
    expect(ran).toBe(1);
  });

  it('o modo Auto não chega para apagar um email', async () => {
    const [tool] = guardTools(
      [
        {
          name: 'trash_email',
          description: '',
          inputSchema: { type: 'object', properties: {} },
          handler: () => Promise.resolve('lixo'),
        },
      ],
      [],
      undefined,
      'chat',
      {
        userId: 'u1',
        conversationId: 'c1',
        turnId: 't1',
        approvals: {
          proposeToolRun: () => Promise.resolve('cartão'),
          runsWithoutAsking: () => Promise.resolve(true),
          runTrusted: () => Promise.resolve('não devia'),
        },
      },
    );
    expect(await tool.handler({ messageIds: ['m1'] })).toBe('cartão');
  });

  it('no chat ao vivo, a ferramenta espera pelo sim no sítio dela, com a regra do programa', async () => {
    const waiting: string[] = [];
    let options: unknown;
    const [tool] = guardTools(
      [
        {
          name: 'server_run_command',
          description: '',
          inputSchema: { type: 'object', properties: {} },
          handler: () => Promise.resolve('feito'),
        },
      ],
      [],
      undefined,
      'chat',
      {
        userId: 'u1',
        conversationId: 'c1',
        turnId: 't1',
        approvals: {
          proposeToolRun: (_u, _a, _t, _i, _s, _c, _run, given) => {
            options = given;
            given?.wait?.onCard?.('card-1');
            return Promise.resolve('Ele aprovou e correu.');
          },
          runsWithoutAsking: () => Promise.resolve(false),
          runTrusted: () => Promise.resolve('não devia'),
        },
        live: {
          agent: 'Jarvis',
          waiting: (agent, name, id) => waiting.push(`${agent}:${name}:${id}`),
          decided: () => undefined,
        },
      },
    );
    expect(await tool.handler({ command: 'systemctl restart nginx' })).toBe(
      'Ele aprovou e correu.',
    );
    expect(waiting).toEqual(['Jarvis:server_run_command:card-1']);
    expect(options).toMatchObject({
      rule: { key: 'server_run_command:systemctl' },
    });
  });

  it('fora de uma conversa, apagar é recusado', async () => {
    const [tool] = guardTools(
      [
        {
          name: 'trash_email',
          description: '',
          inputSchema: { type: 'object', properties: {} },
          handler: () => Promise.resolve('lixo'),
        },
      ],
      [],
      undefined,
      'comment',
    );
    expect(await tool.handler({})).toMatch(/Recusado/);
  });
});
