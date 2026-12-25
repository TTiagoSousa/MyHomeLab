import { diagramStatus, PingResultView } from './diagramStatus';
import { Diagram } from '../structure.types';
import { targetHost } from 'src/workflow/helpers/targetHost';

const at = new Date('2026-12-12T10:00:00Z');

const result = (over: Partial<PingResultView>): PingResultView => ({
  workflowId: 'w1',
  workflowName: 'Routers',
  nodeId: 'ping',
  key: 'k',
  name: 'k',
  url: 'k',
  host: 'k',
  accountId: null,
  serverConnectionId: null,
  vmid: null,
  up: true,
  latencyMs: 5,
  error: null,
  checkedAt: at,
  fresh: true,
  ...over,
});

const diagram: Diagram = {
  nodes: [
    { id: 'internet', kind: 'internet', label: 'Internet' },
    {
      id: 'router:t1',
      kind: 'router',
      label: 'Router',
      ref: { type: 'router', id: 't1' },
    },
    {
      id: 'server:s1',
      kind: 'server',
      label: 'pve',
      ref: { type: 'server', id: 's1' },
    },
    {
      id: 'guest:s1:101',
      kind: 'guest',
      label: 'nextcloud',
      ref: { type: 'guest', id: 's1:101' },
    },
    {
      id: 'app:a1',
      kind: 'app',
      label: 'Nextcloud',
      ref: { type: 'app', id: 'a1' },
    },
  ],
  edges: [],
};

const hosts = {
  routers: new Map([['t1', targetHost('https://192.168.1.1')]]),
  servers: new Map([['s1', targetHost('192.168.1.10')]]),
};

describe('diagramStatus', () => {
  it('a base de dados pela chave do ping às bases, sem pintar a app dela', () => {
    const withDatabase: Diagram = {
      nodes: [
        ...diagram.nodes,
        {
          id: 'database:a1:analytics',
          kind: 'database',
          label: 'analytics',
          ref: { type: 'database', id: 'a1:analytics' },
        },
      ],
      edges: [],
    };
    const status = diagramStatus(
      withDatabase,
      [
        result({ key: 'a1', accountId: 'a1', up: true }),
        result({
          nodeId: 'bases',
          key: 'db:a1:analytics',
          name: 'analytics',
          up: false,
          error: 'a base de dados não existe',
        }),
      ],
      hosts,
    );
    expect(status.nodes['database:a1:analytics']).toMatchObject({
      state: 'down',
      via: 'ping',
    });
    expect(status.nodes['app:a1']).toMatchObject({ state: 'up' });
  });

  it('o router pelo host, a app pelo id, o CT e o servidor pelas apps lá dentro', () => {
    const status = diagramStatus(
      diagram,
      [
        result({
          key: 'https://192.168.1.1',
          name: '192.168.1.1',
          host: '192.168.1.1',
        }),
        result({
          workflowId: 'w2',
          key: 'a1',
          accountId: 'a1',
          serverConnectionId: 's1',
          vmid: 101,
          up: false,
          error: 'Não respondeu',
        }),
      ],
      hosts,
    );
    expect(status.nodes['router:t1']).toMatchObject({
      state: 'up',
      via: 'ping',
    });
    expect(status.nodes['app:a1']).toMatchObject({
      state: 'down',
      via: 'ping',
    });
    expect(status.nodes['guest:s1:101']).toMatchObject({
      state: 'down',
      via: 'derived',
      upCount: 0,
      total: 1,
    });
    expect(status.nodes['server:s1']).toMatchObject({ state: 'down' });
    expect(status.nodes.internet).toBeUndefined();
    expect(status.targets.map((target) => target.boxId)).toEqual([
      'router:t1',
      'app:a1',
    ]);
  });

  it('um endereço que nenhuma caixa reconhece fica sem caixa, até ser ligado à mão', () => {
    const dns = result({
      key: '1.1.1.1:53',
      name: '1.1.1.1:53',
      host: '1.1.1.1',
    });
    expect(diagramStatus(diagram, [dns], hosts).targets[0]).toMatchObject({
      boxId: null,
      via: null,
    });
    const linked: Diagram = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === 'internet'
          ? {
              ...node,
              statusFrom: {
                workflowId: 'w1',
                nodeId: 'ping',
                key: '1.1.1.1:53',
              },
            }
          : node,
      ),
    };
    const status = diagramStatus(linked, [dns], hosts);
    expect(status.nodes.internet).toMatchObject({ state: 'up', via: 'manual' });
    expect(status.targets[0]).toMatchObject({
      boxId: 'internet',
      via: 'manual',
    });
  });

  it('um resultado fora do tempo fica cinzento, e o mais recente que conta ganha', () => {
    const status = diagramStatus(
      diagram,
      [
        result({ key: 'old', host: '192.168.1.1', up: false, fresh: false }),
        result({
          key: 'new',
          host: '192.168.1.1',
          checkedAt: new Date(at.getTime() - 60_000),
        }),
      ],
      hosts,
    );
    expect(status.nodes['router:t1'].state).toBe('up');
    const stale = diagramStatus(
      diagram,
      [result({ host: '192.168.1.1', fresh: false })],
      hosts,
    );
    expect(stale.nodes['router:t1'].state).toBe('stale');
  });

  it('um aparelho da casa (o dongle Zigbee) acende pelo ping da app ou por um ping ao endereço dele', () => {
    const withDongle: Diagram = {
      nodes: [
        {
          id: 'app:zb',
          kind: 'device',
          label: 'Dongle',
          ref: { type: 'app', id: 'zb' },
        },
      ],
      edges: [],
    };
    const deviceHosts = {
      ...hosts,
      apps: new Map([['zb', targetHost('http://192.0.2.10')]]),
    };
    const byHost = diagramStatus(
      withDongle,
      [result({ key: 'http://192.0.2.10', host: '192.0.2.10', up: false })],
      deviceHosts,
    );
    expect(byHost.nodes['app:zb']).toMatchObject({
      state: 'down',
      via: 'ping',
    });
    const byAccount = diagramStatus(
      withDongle,
      [
        result({ key: 'zb', accountId: 'zb', host: '192.0.2.10' }),
        result({ key: 'other', accountId: 'x', host: '192.0.2.10', up: false }),
      ],
      deviceHosts,
    );
    expect(byAccount.nodes['app:zb']).toMatchObject({ state: 'up' });
  });
});
