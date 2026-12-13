import { tcpTarget } from './tcpTarget';

describe('tcpTarget', () => {
  it('uma base de dados ligada por URL dá host:porta', () => {
    expect(tcpTarget('postgres://192.168.1.20:5433/app?sslmode=disable')).toBe(
      '192.168.1.20:5433',
    );
    expect(tcpTarget('postgres://db.test/app')).toBe('db.test:5432');
  });

  it('http, tcp sem porta e lixo não dão nada', () => {
    expect(tcpTarget('https://app.test')).toBeNull();
    expect(tcpTarget('tcp://db.test')).toBeNull();
    expect(tcpTarget('não é endereço')).toBeNull();
    expect(tcpTarget(null)).toBeNull();
  });
});
