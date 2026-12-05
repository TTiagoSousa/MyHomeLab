import { permissionPath, readPermissions } from './readPermissions';

describe('o Read do Claude Code só vê os ficheiros da corrida', () => {
  it('caminhos absolutos na forma das regras', () => {
    expect(permissionPath('C:\\Users\\x\\Temp\\mhl-claude-1\\files')).toBe(
      '//c/Users/x/Temp/mhl-claude-1/files',
    );
    expect(permissionPath('/tmp/mhl-claude-1/files/')).toBe(
      '//tmp/mhl-claude-1/files',
    );
  });

  it('permite a pasta dos ficheiros e nega a configuração, o código e os .env', () => {
    const rules = readPermissions('/tmp/run/files', [
      '/tmp/cfg',
      '/opt/myhomelab',
    ]);
    expect(rules.permissions.allow).toContain('Read(//tmp/run/files/**)');
    expect(rules.permissions.allow).not.toContain('Read');
    expect(rules.permissions.deny).toEqual(
      expect.arrayContaining([
        'Read(//tmp/cfg/**)',
        'Read(//opt/myhomelab/**)',
        'Read(**/.env)',
        'Read(**/mcp.json)',
      ]),
    );
  });
});

describe('uma pasta negada que contém a dos ficheiros', () => {
  it('fica de fora (senão os ficheiros não se liam)', () => {
    const rules = readPermissions(
      'C:\\Users\\x\\AppData\\Local\\Temp\\r\\files',
      ['C:\\Users\\x', 'C:\\Users\\x\\MyHomeLab'],
    );
    expect(rules.permissions.deny).not.toContain('Read(//c/Users/x/**)');
    expect(rules.permissions.deny).toContain('Read(//c/Users/x/MyHomeLab/**)');
  });
});
