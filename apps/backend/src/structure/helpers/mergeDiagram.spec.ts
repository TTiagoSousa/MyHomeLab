import { mergeDiagram } from './mergeDiagram';
import { parseDiagram } from './parseDiagram';
import { jsonFromReply } from './jsonFromReply';
import { Diagram, StructureInventory } from '../structure.types';

const inventory: StructureInventory = {
  house: { id: 'h1', name: 'Lisboa', address: null },
  rooms: [{ id: 'r1', name: 'Escritório' }],
  servers: [
    {
      id: 's1',
      name: 'pve',
      host: '192.168.1.10',
      roomId: 'r1',
      guests: [{ vmid: 101, name: 'adguard', type: 'lxc', status: 'running' }],
    },
  ],
  routers: [
    {
      id: 't1',
      name: 'AX55',
      kind: 'router',
      host: '192.168.1.1',
      roomId: null,
    },
  ],
  apps: [],
};

const previous: Diagram = {
  nodes: [
    {
      id: 'server:s1',
      kind: 'server',
      label: 'pve',
      ref: { type: 'server', id: 's1' },
      x: 400,
      y: 120,
    },
    {
      id: 'switch',
      kind: 'switch',
      label: 'Switch da sala',
      x: 10,
      y: 10,
      manual: true,
    },
  ],
  edges: [
    { id: 'e-manual', source: 'switch', target: 'server:s1', manual: true },
  ],
};

describe('mergeDiagram', () => {
  it('num refazer da IA, as caixas que já existiam ficam onde estavam', () => {
    const merged = mergeDiagram(
      previous,
      {
        nodes: [
          {
            id: 'x',
            kind: 'server',
            label: 'pve',
            ref: { type: 'server', id: 's1' },
            x: 0,
            y: 0,
          },
        ],
        edges: [],
      },
      inventory,
      { from: 'ai' },
    );
    const server = merged.nodes.find((node) => node.id === 'server:s1');
    expect(server).toMatchObject({ x: 400, y: 120 });
  });

  it('a origem do estado fica quando não vem (IA, Jarvis) e sai com null', () => {
    const statusFrom = { workflowId: 'w1', nodeId: 'ping', key: '1.1.1.1:53' };
    const linked: Diagram = {
      ...previous,
      nodes: [{ ...previous.nodes[0], statusFrom }, previous.nodes[1]],
    };
    const { statusFrom: _drop, ...plain } = linked.nodes[0];
    const kept = mergeDiagram(
      linked,
      { nodes: [plain], edges: [] },
      inventory,
      { from: 'user' },
    );
    expect(kept.nodes[0].statusFrom).toEqual(statusFrom);
    const parsed = parseDiagram({ nodes: [{ ...plain, statusFrom: null }] });
    const removed = mergeDiagram(linked, parsed, inventory, { from: 'user' });
    expect(removed.nodes[0].statusFrom).toBeUndefined();
  });

  it('a IA não desenha a casa nem as divisões como caixas (são molduras)', () => {
    const merged = mergeDiagram(
      { nodes: [], edges: [] },
      {
        nodes: [
          { id: 'casa', kind: 'custom', label: 'Lisboa' },
          { id: 'sala', kind: 'custom', label: ' escritório ' },
          { id: 'sw', kind: 'switch', label: 'Switch' },
        ],
        edges: [
          { id: 'e1', source: 'casa', target: 'sala' },
          { id: 'e2', source: 'casa', target: 'sw' },
        ],
      },
      inventory,
      { from: 'ai' },
    );
    expect(merged.nodes.map((node) => node.id)).toEqual(['sw']);
    expect(merged.edges).toEqual([]);
  });

  it('a página pode mudar a posição de uma caixa', () => {
    const merged = mergeDiagram(
      previous,
      { nodes: [{ ...previous.nodes[0], x: 50, y: 60 }], edges: [] },
      inventory,
      { from: 'user' },
    );
    const server = merged.nodes.find((node) => node.id === 'server:s1');
    expect(server).toMatchObject({ x: 50, y: 60 });
  });

  it('a IA não inventa: refs que não existem saem, e as ligações a elas também', () => {
    const merged = mergeDiagram(
      previous,
      {
        nodes: [
          {
            id: 'a',
            kind: 'server',
            label: 'pve',
            ref: { type: 'server', id: 's1' },
          },
          {
            id: 'b',
            kind: 'server',
            label: 'fantasma',
            ref: { type: 'server', id: 'nao-existe' },
          },
          {
            id: 'c',
            kind: 'guest',
            label: 'adguard',
            ref: { type: 'guest', id: 's1:101' },
            roomId: 'outra',
          },
        ],
        edges: [
          { id: '1', source: 'a', target: 'c', kind: 'runs' },
          { id: '2', source: 'a', target: 'b' },
        ],
      },
      inventory,
      { from: 'ai' },
    );
    const ids = merged.nodes.map((node) => node.id);
    expect(ids).toContain('server:s1');
    expect(ids).toContain('guest:s1:101');
    expect(ids).not.toContain('b');
    expect(
      merged.nodes.find((node) => node.id === 'guest:s1:101')?.roomId,
    ).toBeNull();
    expect(
      merged.edges.some(
        (edge) => edge.source === 'server:s1' && edge.target === 'guest:s1:101',
      ),
    ).toBe(true);
    expect(merged.edges.some((edge) => edge.target === 'b')).toBe(false);
  });

  it('a IA mantém as posições e tudo o que ele pôs à mão', () => {
    const merged = mergeDiagram(
      previous,
      {
        nodes: [
          {
            id: 'x',
            kind: 'server',
            label: 'pve',
            ref: { type: 'server', id: 's1' },
          },
        ],
        edges: [],
      },
      inventory,
      { from: 'ai' },
    );
    expect(merged.nodes.find((node) => node.id === 'server:s1')).toMatchObject({
      x: 400,
      y: 120,
    });
    expect(merged.nodes.find((node) => node.id === 'switch')).toMatchObject({
      manual: true,
      label: 'Switch da sala',
    });
    expect(merged.edges.map((edge) => edge.id)).toContain('e-manual');
  });

  it('a IA só tira uma caixa manual quando ele pede', () => {
    const merged = mergeDiagram(previous, { nodes: [], edges: [] }, inventory, {
      from: 'ai',
      removeManual: ['switch'],
    });
    expect(merged.nodes.map((node) => node.id)).not.toContain('switch');
    expect(merged.edges).toEqual([]);
  });

  it('gravar da página: o que é novo fica dele, o que falta sai', () => {
    const merged = mergeDiagram(
      previous,
      {
        nodes: [
          {
            id: 'server:s1',
            kind: 'server',
            label: 'pve',
            ref: { type: 'server', id: 's1' },
            x: 1,
            y: 2,
          },
          { id: 'nas', kind: 'custom', label: 'NAS', x: 5, y: 6 },
        ],
        edges: [{ id: 'n1', source: 'nas', target: 'server:s1' }],
      },
      inventory,
      { from: 'user' },
    );
    expect(merged.nodes.map((node) => node.id)).toEqual(['server:s1', 'nas']);
    expect(merged.nodes[0].manual).toBeUndefined();
    expect(merged.nodes[1].manual).toBe(true);
    expect(merged.edges[0].manual).toBe(true);
  });
});

describe('parseDiagram e jsonFromReply', () => {
  it('gravar da página sem a lista de aparelhos não apaga os aparelhos', () => {
    const device = {
      id: 'device:aa:bb:cc:dd:ee:ff',
      kind: 'device' as const,
      label: 'Portátil',
      ref: { type: 'device' as const, id: 'aa:bb:cc:dd:ee:ff' },
    };
    const merged = mergeDiagram(
      { nodes: [device], edges: [] },
      { nodes: [device], edges: [] },
      inventory,
      { from: 'user' },
    );
    expect(merged.nodes.map((node) => node.id)).toContain(device.id);
  });

  it('com a lista lida, um aparelho que já estava e agora está desligado fica', () => {
    const device = {
      id: 'device:aa:bb:cc:dd:ee:ff',
      kind: 'device' as const,
      label: 'Portátil',
      ref: { type: 'device' as const, id: 'aa:bb:cc:dd:ee:ff' },
    };
    const withDevices: StructureInventory = {
      ...inventory,
      routers: inventory.routers.map((router) => ({ ...router, devices: [] })),
    };
    const kept = mergeDiagram(
      { nodes: [device], edges: [] },
      { nodes: [device], edges: [] },
      withDevices,
      { from: 'ai' },
    );
    expect(kept.nodes.map((node) => node.id)).toContain(device.id);
    const invented = mergeDiagram(
      { nodes: [], edges: [] },
      { nodes: [device], edges: [] },
      withDevices,
      { from: 'ai' },
    );
    expect(invented.nodes).toHaveLength(0);
  });

  it('limpa tipos desconhecidos e caixas sem nome', () => {
    const parsed = parseDiagram({
      nodes: [
        { id: 'a', kind: 'nave', label: ' Coisa ' },
        { id: 'b', kind: 'server' },
      ],
      edges: [{ source: 'a', target: 'a', kind: 'laser' }],
    });
    expect(parsed.nodes).toEqual([
      { id: 'a', kind: 'custom', label: 'Coisa', roomId: null },
    ]);
    expect(parsed.edges[0]).toEqual({ id: 'a->a', source: 'a', target: 'a' });
  });

  it('tira o JSON da resposta da IA, com ou sem bloco', () => {
    expect(
      jsonFromReply('Aqui está:\n```json\n{"nodes":[],"edges":[]}\n```'),
    ).toEqual({ nodes: [], edges: [] });
    expect(jsonFromReply('sem json')).toBeNull();
  });
});
