import { backupLocationKey } from './backupLocationKey';

const nextcloud = {
  kind: 'NEXTCLOUD',
  accountId: null,
  url: 'https://cloud.example.com/',
  username: 'Ana',
  folder: 'backups',
};

describe('backupLocationKey', () => {
  it('a mesma pasta no mesmo Nextcloud dá a mesma chave, mesmo escrita de outra forma', () => {
    expect(backupLocationKey(nextcloud, 'myhomelab')).toBe(
      backupLocationKey(
        { ...nextcloud, url: 'https://CLOUD.example.com', username: 'ana' },
        '/myhomelab/',
      ),
    );
  });

  it('outra pasta ou outro destino dá outra chave', () => {
    expect(backupLocationKey(nextcloud, 'a')).not.toBe(
      backupLocationKey(nextcloud, 'b'),
    );
    expect(
      backupLocationKey({ ...nextcloud, kind: 'LOCAL' }, 'myhomelab'),
    ).not.toBe(backupLocationKey(nextcloud, 'myhomelab'));
  });
});
