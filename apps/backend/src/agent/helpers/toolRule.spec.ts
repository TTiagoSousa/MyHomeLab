import { commandProgram, toolRuleFor } from './toolRule';

describe('commandProgram', () => {
  it('tira sudo, variáveis e o pct exec', () => {
    expect(commandProgram('sudo apt-get install -y nginx')).toBe('apt-get');
    expect(
      commandProgram('DEBIAN_FRONTEND=noninteractive apt-get upgrade'),
    ).toBe('apt-get');
    expect(
      commandProgram('pct exec 129 -- proxmox-backup-manager datastore list'),
    ).toBe('proxmox-backup-manager');
    expect(commandProgram('/usr/sbin/service nginx restart')).toBe('service');
  });

  it('não dá regra a comandos compostos', () => {
    expect(commandProgram('apt-get update && apt-get upgrade')).toBeNull();
    expect(commandProgram('echo x > /etc/hosts')).toBeNull();
    expect(commandProgram('ls\nrm -rf /')).toBeNull();
    expect(commandProgram('echo $(whoami)')).toBeNull();
  });
});

describe('toolRuleFor', () => {
  it('um comando vale pelo programa', () => {
    expect(
      toolRuleFor('server_run_command', { command: 'systemctl restart nginx' }),
    ).toEqual({ key: 'server_run_command:systemctl', label: '"systemctl"' });
  });

  it('o que apaga de vez ou pede sempre não tem regra', () => {
    expect(
      toolRuleFor('server_run_command', { command: 'rm -rf /var/tmp/x' }),
    ).toBeNull();
    expect(toolRuleFor('send_email_draft', {})).toBeNull();
    expect(toolRuleFor('postgres_execute', { sql: 'drop table x' })).toBeNull();
  });

  it('as outras ferramentas valem pelo nome', () => {
    expect(toolRuleFor('pve_rollback_snapshot', {})?.key).toBe(
      'pve_rollback_snapshot',
    );
  });
});
