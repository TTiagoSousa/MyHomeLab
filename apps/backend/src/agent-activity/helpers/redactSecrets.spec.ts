import { redactSecrets } from './redactSecrets';

describe('segredos no registo dos agentes', () => {
  it('pares chave=valor com nomes de segredos', () => {
    const text = redactSecrets(
      'DB_PASSWORD=hunter2 API_KEY: "abc def" client_secret=xyz senha: 1234 porta=5432',
    );
    expect(text).not.toMatch(/hunter2|abc def|xyz|1234/);
    expect(text).toContain('DB_PASSWORD=[removido]');
    expect(text).toContain('porta=5432');
  });

  it('tokens Bearer, JWT e chaves privadas', () => {
    const text = redactSecrets(
      'Authorization: Bearer abcdefgh12345678 e eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaA\n-----END OPENSSH PRIVATE KEY-----',
    );
    expect(text).not.toMatch(/abcdefgh12345678|eyJhbGciOi|b3BlbnNzaA/);
    expect(text).toContain('Bearer [removido]');
    expect(text).toContain('[chave privada removida]');
  });

  it('hexadecimal e base64 compridos, mas não texto normal', () => {
    const text = redactSecrets(
      `chave ${'a1'.repeat(20)} e ${'Ab3xY9'.repeat(8)} no CT 114 em /var/lib/docker/volumes/immich_data`,
    );
    expect(text).not.toContain('a1a1a1');
    expect(text).not.toContain('Ab3xY9');
    expect(text).toContain('/var/lib/docker/volumes/immich_data');
    expect(text).toContain('CT 114');
  });
});
