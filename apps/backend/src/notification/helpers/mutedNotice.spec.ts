import { isDecision, noticeText } from './mutedNotice';

describe('noticeText', () => {
  it('ignora as horas e as datas', () => {
    expect(noticeText('Site em baixo', 'Hora: 02/01/2027, 10:32')).toBe(
      noticeText('Site em baixo', 'Hora: 03/01/2027, 11:05:09'),
    );
  });

  it('conta os números que não são horas', () => {
    expect(noticeText('Disco', '17 setores pendentes.')).not.toBe(
      noticeText('Disco', '20 setores pendentes.'),
    );
  });
});

describe('isDecision', () => {
  it('reconhece os pedidos de decisão', () => {
    expect(isDecision('update-waiting:abc')).toBe(true);
    expect(isDecision('disk:pve:abc')).toBe(false);
    expect(isDecision(null)).toBe(false);
  });
});
