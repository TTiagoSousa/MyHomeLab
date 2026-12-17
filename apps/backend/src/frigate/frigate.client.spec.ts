import { frigateTag, normalizeFrigateUrl } from './frigate.client';

describe('frigate.client', () => {
  it('tira o commit da versão do Frigate', () => {
    expect(frigateTag('0.16.2-4d58206')).toBe('v0.16.2');
    expect(frigateTag('v0.17.0')).toBe('v0.17.0');
  });

  it('limpa o endereço colado da interface', () => {
    expect(normalizeFrigateUrl('https://192.168.1.30:8971/review?id=1')).toBe(
      'https://192.168.1.30:8971',
    );
    expect(normalizeFrigateUrl('http://nvr.example.com:5000/api/')).toBe(
      'http://nvr.example.com:5000',
    );
  });
});
