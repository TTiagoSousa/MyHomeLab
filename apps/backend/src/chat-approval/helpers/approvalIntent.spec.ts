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
        id: 'c-1',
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
        id: 'c-1',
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
      id: 'c-2',
    });
    expect(approvalIntent('envia a fatura', [email, snapshot])).toEqual({
      decision: 'approve',
      id: 'c-1',
    });
    expect(approvalIntent('ok c-2', [email, snapshot])).toEqual({
      decision: 'approve',
      id: 'c-2',
    });
  });

  it('sem cartões por decidir, não há nada', () => {
    expect(approvalIntent('sim', [])).toMatch(/Não há/);
  });
});
