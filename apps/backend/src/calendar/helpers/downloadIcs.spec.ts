import { addressKind, downloadIcs } from './downloadIcs';

describe('addressKind', () => {
  it('a própria máquina e o link-local nunca passam', () => {
    for (const address of [
      '127.0.0.1',
      '::1',
      '169.254.169.254',
      '0.0.0.0',
      'fe80::1',
      '::ffff:127.0.0.1',
    ])
      expect(addressKind(address)).toBe('blocked');
  });

  it('a rede de casa é privada', () => {
    for (const address of ['192.168.1.10', '10.0.0.5', '172.20.1.1', 'fd00::1'])
      expect(addressKind(address)).toBe('private');
  });

  it('os endereços públicos passam', () => {
    expect(addressKind('192.0.2.10')).toBe('public');
    expect(addressKind('2001:db8::1')).toBe('public');
  });
});

describe('downloadIcs', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('recusa um endereço da rede de casa a quem não é admin, sem o pedir', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    await expect(
      downloadIcs('http://192.168.1.10/cal.ics', false),
    ).rejects.toThrow('rede interna');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('recusa um redirect para a própria máquina', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1:3100/x' },
      }),
    );
    await expect(
      downloadIcs('http://192.0.2.10/cal.ics', false),
    ).rejects.toThrow('rede interna');
  });

  it('corta o corpo quando passa dos 5 MB, mesmo sem content-length', async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 8) controller.close();
        else controller.enqueue(chunk);
      },
    });
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(body, { status: 200 }));
    await expect(
      downloadIcs('http://192.0.2.10/cal.ics', false),
    ).rejects.toThrow('>5 MB');
    expect(sent).toBeLessThan(8);
  });

  it('devolve o calendário de um endereço público', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR', { status: 200 }),
      );
    await expect(
      downloadIcs('http://192.0.2.10/cal.ics', false),
    ).resolves.toContain('BEGIN:VCALENDAR');
  });
});
