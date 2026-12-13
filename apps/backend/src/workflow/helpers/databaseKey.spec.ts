import { databaseKey, parseDatabaseKey } from './databaseKey';

describe('databaseKey', () => {
  it('ida e volta, com dois pontos no nome', () => {
    expect(databaseKey('a1', 'logs:2026')).toBe('db:a1:logs:2026');
    expect(parseDatabaseKey('db:a1:logs:2026')).toEqual({
      accountId: 'a1',
      name: 'logs:2026',
    });
  });

  it('outras chaves não são bases', () => {
    expect(parseDatabaseKey('a1')).toBeNull();
    expect(parseDatabaseKey('db:a1')).toBeNull();
    expect(parseDatabaseKey('db::x')).toBeNull();
  });
});
