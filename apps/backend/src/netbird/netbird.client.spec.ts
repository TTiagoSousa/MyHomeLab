import {
  createNetbirdClient,
  maskSetupKey,
  normalizeNetbirdUrl,
  policyBody,
} from './netbird.client';
import { readNetbirdStatus } from './netbirdStatus';

const reply = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

const ACCOUNT = {
  id: 'acc1',
  domain: 'example.com',
  settings: {
    peer_login_expiration_enabled: true,
    peer_login_expiration: 86400,
    peer_inactivity_expiration_enabled: false,
    peer_inactivity_expiration: 600,
    regular_users_view_blocked: true,
    peer_expose_enabled: false,
    peer_expose_groups: [],
    extra: {
      peer_approval_enabled: false,
      user_approval_required: false,
      network_traffic_logs_enabled: false,
      network_traffic_logs_groups: [],
      network_traffic_packet_counter_enabled: false,
    },
  },
};

const PEER = {
  id: 'p1',
  name: 'servidor',
  ip: '100.64.0.1',
  connected: true,
  last_seen: '2026-12-26T10:00:00Z',
  os: 'Linux',
  version: '0.36.0',
  groups: [{ id: 'g1', name: 'All' }],
  ssh_enabled: false,
  login_expiration_enabled: true,
  login_expired: false,
  inactivity_expiration_enabled: false,
};

describe('cliente do NetBird', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());

  it('limpa o endereço: sem protocolo é https, tira /api e as páginas do painel; o painel da cloud dá a API', () => {
    expect(normalizeNetbirdUrl('')).toBe('https://api.netbird.io');
    expect(normalizeNetbirdUrl('netbird.example.com:33073/api/')).toBe(
      'https://netbird.example.com:33073',
    );
    expect(normalizeNetbirdUrl('https://netbird.example.com/peers')).toBe(
      'https://netbird.example.com',
    );
    expect(normalizeNetbirdUrl('https://app.netbird.io/peers')).toBe(
      'https://api.netbird.io',
    );
  });

  it('manda o token com o esquema Token (não Bearer) e fala com <endereço>/api', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply({ id: 'u1', name: 'myhomelab', is_service_user: true }),
    );
    const user = await createNetbirdClient(
      'https://api.netbird.io',
      'nbp_x',
    ).currentUser();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.netbird.io/api/users/current');
    expect(init?.headers).toMatchObject({ Authorization: 'Token nbp_x' });
    expect(user.name).toBe('myhomelab');
  });

  it('um 401 diz que o token foi recusado; um 403 que falta permissão', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'token invalid', code: 401 }, 401),
    );
    const client = createNetbirdClient('https://api.netbird.io', 'x');
    await expect(client.peers()).rejects.toThrow('recusou o token');
    fetchMock.mockImplementationOnce(() =>
      reply({ message: 'forbidden', code: 403 }, 403),
    );
    await expect(client.peers()).rejects.toThrow('não tem permissão');
  });

  it('uma página HTML em vez de JSON (o painel, um login) dá um erro claro', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply('<!doctype html><html></html>'),
    );
    await expect(
      createNetbirdClient('https://netbird.example.com', 'x').peers(),
    ).rejects.toThrow('página HTML');
  });

  it('sem resposta (rede em baixo) diz que não foi possível falar com o NetBird', async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.reject(new TypeError('fetch failed')),
    );
    await expect(
      createNetbirdClient('https://netbird.example.com', 'x').peers(),
    ).rejects.toThrow('Não foi possível falar com o NetBird');
  });

  it('as chaves de configuração saem sempre mascaradas', async () => {
    fetchMock.mockImplementationOnce(() =>
      reply([
        {
          id: 'k1',
          name: 'servidores',
          key: 'A6160C2B-1234-5678-9ABC-DEF012345678',
          valid: true,
          revoked: false,
          used_times: 1,
          type: 'reusable',
        },
      ]),
    );
    const [key] = await createNetbirdClient(
      'https://api.netbird.io',
      'x',
    ).setupKeys();
    expect(key.key).toBe('A6160****');
    expect(maskSetupKey('A6160****')).toBe('A6160****');
    expect(maskSetupKey('')).toBe('');
  });

  it('mudar um peer parte do que está: o PUT leva o nome, o SSH e as expirações', async () => {
    fetchMock
      .mockImplementationOnce(() => reply(PEER))
      .mockImplementationOnce(() => reply({ ...PEER, ssh_enabled: true }));
    await createNetbirdClient('https://api.netbird.io', 'x').updatePeer('p1', {
      ssh_enabled: true,
    });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://api.netbird.io/api/peers/p1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual({
      name: 'servidor',
      ssh_enabled: true,
      login_expiration_enabled: true,
      inactivity_expiration_enabled: false,
    });
  });

  it('as definições da conta mudam a partir das que estão (o PUT substitui-as todas)', async () => {
    fetchMock
      .mockImplementationOnce(() => reply([ACCOUNT]))
      .mockImplementationOnce(() => reply(ACCOUNT));
    await createNetbirdClient(
      'https://api.netbird.io',
      'x',
    ).updateAccountSettings({
      peer_login_expiration: 7 * 86400,
      extra: { peer_approval_enabled: true },
    });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://api.netbird.io/api/accounts/acc1');
    const body = JSON.parse(init?.body as string) as {
      settings: typeof ACCOUNT.settings;
    };
    expect(body.settings.peer_login_expiration).toBe(604800);
    expect(body.settings.peer_login_expiration_enabled).toBe(true);
    expect(body.settings.regular_users_view_blocked).toBe(true);
    expect(body.settings.extra.peer_approval_enabled).toBe(true);
    expect(body.settings.extra.user_approval_required).toBe(false);
  });

  it('a política vai com os ids dos grupos nas regras', () => {
    const body = policyBody({
      name: 'Admins',
      enabled: true,
      rules: [
        {
          name: 'Admins',
          enabled: true,
          action: 'accept',
          bidirectional: true,
          protocol: 'all',
          sources: [{ id: 'g1', name: 'Admins' }],
          destinations: ['g2'],
        },
      ],
    });
    expect(body.rules[0]).toMatchObject({
      sources: ['g1'],
      destinations: ['g2'],
    });
  });

  it('revogar uma chave mantém os grupos dela e não devolve a chave inteira', async () => {
    fetchMock
      .mockImplementationOnce(() =>
        reply({ id: 'k1', name: 'c', auto_groups: ['g1'], key: 'ABCDEFGH' }),
      )
      .mockImplementationOnce(() =>
        reply({ id: 'k1', name: 'c', revoked: true, key: 'ABCDEFGH' }),
      );
    const saved = await createNetbirdClient(
      'https://api.netbird.io',
      'x',
    ).revokeSetupKey('k1');
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string)).toEqual({
      revoked: true,
      auto_groups: ['g1'],
    });
    expect(saved.key).toBe('ABCDE****');
  });

  it('o estado junta peers, grupos, políticas e rotas; uma parte sem permissão fica vazia', async () => {
    fetchMock.mockImplementation((input) => {
      const url = input as string;
      if (url.endsWith('/users/current'))
        return reply({ id: 'u1', name: 'svc', is_service_user: true });
      if (url.endsWith('/accounts')) return reply([ACCOUNT]);
      if (url.endsWith('/peers'))
        return reply([
          PEER,
          { ...PEER, id: 'p2', name: 'portátil', connected: false },
        ]);
      if (url.endsWith('/groups'))
        return reply([{ id: 'g1', name: 'All', peers_count: 2 }]);
      if (url.endsWith('/policies'))
        return reply([
          { id: 'po1', name: 'Default', enabled: true, rules: [{}] },
        ]);
      if (url.endsWith('/routes'))
        return reply([
          {
            id: 'r1',
            network_id: 'casa',
            description: 'LAN',
            network: '10.0.0.0/24',
            enabled: true,
            peer: 'p1',
            groups: ['g1'],
            metric: 9999,
            masquerade: true,
          },
        ]);
      return reply({ message: 'forbidden' }, 403);
    });
    const status = await readNetbirdStatus(
      createNetbirdClient('https://api.netbird.io', 'x'),
    );
    expect(status.peersOnline).toBe(1);
    expect(status.peers.map((peer) => peer.name)).toEqual([
      'servidor',
      'portátil',
    ]);
    expect(status.groups).toEqual([
      { id: 'g1', name: 'All', peers: 2, resources: 0 },
    ]);
    expect(status.routes[0]).toMatchObject({
      target: '10.0.0.0/24',
      via: 'servidor',
      groups: ['All'],
    });
    expect(status.networks).toEqual([]);
    expect(status.account.peerLoginExpirationHours).toBe(24);
  });
});
