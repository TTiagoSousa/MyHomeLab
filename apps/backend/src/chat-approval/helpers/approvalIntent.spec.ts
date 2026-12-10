import { approvalIntent } from './approvalIntent';

const email = {
  id: 'c-1',
  text: 'enviar o email "Fatura março" para ana@example.com',
};
const snapshot = {
  id: 'c-2',
  text: 'pve_delete_snapshot (vmid: 105; snapshot: antes-upgrade)',
};

describe('o sim dele a um cartão do chat', () => {
  it('um sim curto decide o único cartão', () => {
    for (const message of [
      'sim',
      'Aprovo!',
      'ok, envia',
      'yes please',
      'Sí, adelante',
      'pode',
    ]) {
      expect(approvalIntent(message, [email])).toEqual({
        decision: 'approve',
        ids: ['c-1'],
      });
    }
  });

  it('um não recusa, e ganha a um sim', () => {
    for (const message of [
      'não',
      'Nao envies',
      'cancel',
      'no',
      'sim... não, cancela',
    ]) {
      expect(approvalIntent(message, [email])).toEqual({
        decision: 'reject',
        ids: ['c-1'],
      });
    }
  });

  it('uma mensagem com outro pedido não aprova nada', () => {
    expect(approvalIntent('sim, mas muda o assunto', [email])).toMatch(
      /Recusado/,
    );
    expect(
      approvalIntent('Lê o email da Ana e depois diz-me o que achas', [email]),
    ).toMatch(/Recusado/);
    expect(approvalIntent('obrigado', [email])).toMatch(/não diz/);
  });

  it('sem mensagem dele ou muito comprida, não decide', () => {
    expect(approvalIntent(undefined, [email])).toMatch(/Recusado/);
    expect(approvalIntent(`sim ${'x'.repeat(200)}`, [email])).toMatch(
      /Recusado/,
    );
  });

  it('com dois cartões, só decide o que ele nomeia', () => {
    expect(approvalIntent('sim', [email, snapshot])).toMatch(/qual/);
    expect(approvalIntent('sim, apaga o snapshot', [email, snapshot])).toEqual({
      decision: 'approve',
      ids: ['c-2'],
    });
    expect(approvalIntent('envia a fatura', [email, snapshot])).toEqual({
      decision: 'approve',
      ids: ['c-1'],
    });
    expect(approvalIntent('ok c-2', [email, snapshot])).toEqual({
      decision: 'approve',
      ids: ['c-2'],
    });
  });

  it('nomeia o cartão pelo porquê, com as palavras dele', () => {
    const format = {
      id: 'c-3',
      text: 'server_run_command (reason: Formatar o disco USB em ext4; command: mkfs.ext4 -L pbs-usb /dev/sdd1)',
    };
    const read = {
      id: 'c-4',
      text: 'server_run_command (reason: Ver os eventos do pool; command: zpool events -v)',
    };
    expect(
      approvalIntent('aprovo o cartão novo da formatação', [format, read]),
    ).toEqual({ decision: 'approve', ids: ['c-3'] });
  });

  it('"podes avançar" aprova o único aberto', () => {
    for (const message of ['podes avançar', 'Podes fazer', 'segue em frente']) {
      expect(approvalIntent(message, [snapshot])).toEqual({
        decision: 'approve',
        ids: ['c-2'],
      });
    }
  });

  it('"aprovo os dois" ou "aprovo tudo" decide todos os abertos', () => {
    for (const message of [
      'aprovo os dois',
      'Aprovo tudo',
      'sim a todos',
      'POdes fazer tudo',
    ]) {
      expect(approvalIntent(message, [email, snapshot])).toEqual({
        decision: 'approve',
        ids: ['c-1', 'c-2'],
      });
    }
    expect(approvalIntent('recusa todos', [email, snapshot])).toEqual({
      decision: 'reject',
      ids: ['c-1', 'c-2'],
    });
  });

  it('um sim com condições não aprova; um não ganha na mesma', () => {
    expect(approvalIntent('sim, só depois', [email])).toMatch(/condições/);
    expect(approvalIntent('aprovo mas antes', [email])).toMatch(/condições/);
    expect(approvalIntent('não, só depois', [email])).toEqual({
      decision: 'reject',
      ids: ['c-1'],
    });
  });

  it('sem cartões por decidir, não há nada', () => {
    expect(approvalIntent('sim', [])).toMatch(/Não há/);
  });
});
