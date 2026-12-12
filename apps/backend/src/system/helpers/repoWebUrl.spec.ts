import { repoWebUrl } from './repoWebUrl';

describe('repoWebUrl', () => {
  it('aceita https e tira as credenciais', () => {
    expect(repoWebUrl('https://user:token@github.com/dono/repo.git')).toBe(
      'https://github.com/dono/repo',
    );
  });

  it('aceita SSH no formato scp', () => {
    expect(repoWebUrl('git@github.com:dono/repo.git')).toBe(
      'https://github.com/dono/repo',
    );
  });

  it('aceita ssh:// com porta', () => {
    expect(repoWebUrl('ssh://git@git.example.com:2222/dono/repo.git')).toBe(
      'https://git.example.com/dono/repo',
    );
  });

  it('devolve null para o resto', () => {
    expect(repoWebUrl('')).toBeNull();
    expect(repoWebUrl('/srv/repo.git')).toBeNull();
  });
});
