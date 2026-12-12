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

  it('uma opção no lugar do programa não é programa', () => {
    expect(commandProgram('sudo -u postgres psql')).toBeNull();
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
    ).toEqual({
      key: 'server_run_command:systemctl restart',
      label: '"systemctl restart"',
    });
  });

  it.each([
    'sudo -u postgres psql -c "select 1"',
    'sudo -u root rm -rf /',
    "bash -c 'rm -rf /'",
    'sh -c x',
    'env rm -rf /',
    'xargs rm',
    'timeout 5 rm -rf /',
    'nice rm -rf /',
    'nohup rm -rf / ',
    'mkfs.ext4 /dev/sdb',
    'wipefs -a /dev/sdb',
    'shred /dev/sdb',
    'poweroff',
    'systemctl poweroff',
    'systemctl stop nginx',
    'systemctl start poweroff.target',
    'systemctl isolate rescue.target',
    'apt remove nginx',
    'apt install -o APT::Update::Pre-Invoke::=reboot x',
    'apt-get install x\\;reboot',
    'find / -delete',
    'docker exec c rm -rf /',
    'docker rm -f c',
    'pct destroy 101',
  ])('"%s" não ganha regra', (command) => {
    expect(toolRuleFor('server_run_command', { command })).toBeNull();
  });

  it('a regra de um comando não deixa passar outra ação do mesmo programa', () => {
    const restart = toolRuleFor('server_run_command', {
      command: 'systemctl restart nginx',
    });
    const stop = toolRuleFor('server_run_command', {
      command: 'systemctl stop nginx',
    });
    expect(restart?.key).not.toBe(stop?.key);
    expect(
      toolRuleFor('server_run_command', {
        command: 'sudo apt-get install -y nginx',
      })?.key,
    ).toBe('server_run_command:apt-get install');
    expect(
      toolRuleFor('server_run_command', { command: 'docker compose up -d' })
        ?.key,
    ).toBe('server_run_command:docker compose up');
  });

  it('uma ferramenta com várias ações vale pela ação', () => {
    expect(
      toolRuleFor('vaultwarden_user_action', { action: 'remove_2fa' })?.key,
    ).toBe('vaultwarden_user_action:remove_2fa');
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
