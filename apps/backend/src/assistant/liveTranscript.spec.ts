import { LiveTranscript, inputLine } from './liveTranscript';

describe('LiveTranscript', () => {
  it('junta o texto do Jarvis e liga o resultado à ferramenta', () => {
    const live = new LiveTranscript();
    const jarvis = live.sink('Jarvis', 0);
    jarvis({ type: 'text_start' });
    jarvis({ type: 'text', delta: 'Vou ' });
    jarvis({ type: 'text', delta: 'ver.' });
    jarvis({
      type: 'tool',
      id: 't1',
      name: 'server_run_command',
      input: { command: 'df -h' },
    });
    jarvis({
      type: 'tool_result',
      id: 't1',
      output: '/dev/sda1',
      isError: false,
    });
    const { steps, rev } = live.since(0);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ kind: 'text', text: 'Vou ver.' });
    expect(steps[1]).toMatchObject({
      kind: 'tool',
      input: 'df -h',
      output: '/dev/sda1',
      status: 'done',
    });
    expect(live.since(rev).steps).toEqual([]);
  });

  it('não mostra o texto dos subagentes (é o relatório ao chefe)', () => {
    const live = new LiveTranscript();
    const infra = live.sink('Infra', 1);
    infra({ type: 'text', delta: 'Relatório' });
    expect(live.since(0).steps).toEqual([]);
  });

  it('põe o cartão no sítio da ferramenta e volta a correr com o sim', () => {
    const live = new LiveTranscript();
    live.sink(
      'Jarvis',
      0,
    )({
      type: 'tool',
      id: 't1',
      name: 'server_run_command',
      input: { command: 'reboot' },
    });
    live.waiting('Jarvis', 'server_run_command', 'card-1');
    expect(live.since(0).steps[0]).toMatchObject({
      status: 'waiting',
      approvalId: 'card-1',
    });
    live.decided('card-1', true);
    expect(live.since(0).steps[0].status).toBe('running');
  });

  it('grava cada passo uma vez, com a resposta dele', () => {
    const live = new LiveTranscript();
    const jarvis = live.sink('Jarvis', 0);
    jarvis({ type: 'text', delta: 'a' });
    expect(live.takeForAnswer()).toHaveLength(1);
    jarvis({ type: 'text_start' });
    jarvis({ type: 'text', delta: 'b' });
    expect(live.takeForAnswer()).toEqual([
      expect.objectContaining({ text: 'b' }),
    ]);
  });
});

describe('inputLine', () => {
  it('mostra o comando, e o resto em JSON', () => {
    expect(inputLine({ command: 'ls', reason: 'x' })).toBe('ls');
    expect(inputLine({ foo: 1 })).toBe('{"foo":1}');
  });
});

describe('segredos nos passos', () => {
  it('o valor de coolify_set_env não aparece no pedido', () => {
    const line = inputLine({ uuid: 'abc', key: 'DB_URL', value: 'pg://x:y@h' });
    expect(line).toContain('DB_URL');
    expect(line).not.toContain('pg://x:y@h');
  });

  it('um segredo revelado não fica gravado com a resposta', () => {
    const live = new LiveTranscript();
    const jarvis = live.sink('Jarvis', 0);
    jarvis({
      type: 'tool',
      id: 't1',
      name: 'infisical_secret_get',
      input: { name: 'API_KEY', reveal: true },
    });
    jarvis({
      type: 'tool_result',
      id: 't1',
      output: 'API_KEY = s3cr3t-valor',
      isError: false,
    });
    expect(live.since(0).steps[0].output).toContain('s3cr3t-valor');
    const saved = live.takeForAnswer();
    expect(saved[0].output).not.toContain('s3cr3t-valor');
    expect(saved[0]).not.toHaveProperty('revealed');
  });

  it('pares password=… no resultado saem limpos', () => {
    const live = new LiveTranscript();
    const jarvis = live.sink('Jarvis', 0);
    jarvis({
      type: 'tool',
      id: 't1',
      name: 'server_run_command',
      input: { command: 'cat .env' },
    });
    jarvis({
      type: 'tool_result',
      id: 't1',
      output: 'DB_PASSWORD=hunter2hunter2',
      isError: false,
    });
    expect(live.takeForAnswer()[0].output).not.toContain('hunter2hunter2');
  });
});
