import { unattendedBlock, unattendedCommandAllowed } from './unattendedTools';

describe('o que um disparo pode alterar', () => {
  it('no chat não há limite', () => {
    expect(unattendedBlock('pve_guest_power', {}, 'chat', true)).toBeNull();
    expect(unattendedBlock('create_agent', {}, 'chat', true)).toBeNull();
  });

  it('um comentário dele numa tarefa conta como o chat', () => {
    expect(
      unattendedBlock(
        'server_run_command',
        { command: 'rm /var/lib/vz/dump/vzdump-lxc-123.tar.zst' },
        'comment',
        true,
      ),
    ).toBeNull();
    expect(
      unattendedBlock('pve_delete_snapshot', {}, 'comment', true),
    ).toBeNull();
  });

  it('as leituras passam sempre', () => {
    expect(unattendedBlock('list_servers', {}, 'schedule', false)).toBeNull();
  });

  it('um disparo comenta e pergunta, mas não reinicia máquinas', () => {
    expect(unattendedBlock('board_comment', {}, 'schedule', true)).toBeNull();
    expect(unattendedBlock('update_start', {}, 'schedule', true)).toBeNull();
    expect(unattendedBlock('pve_guest_power', {}, 'schedule', true)).toMatch(
      /Recusado/,
    );
    expect(
      unattendedBlock('tplink_router_port_forward', {}, 'schedule', true),
    ).toMatch(/Recusado/);
  });

  it('nunca envia emails nem muda a equipa sem ele, nem numa instalação', () => {
    for (const source of ['schedule', 'study', 'install', 'verify']) {
      expect(unattendedBlock('send_email_draft', {}, source, true)).toMatch(
        /Recusado/,
      );
      expect(unattendedBlock('update_agent', {}, source, true)).toMatch(
        /Recusado/,
      );
    }
  });

  it('só o estudo grava o estudo', () => {
    expect(unattendedBlock('update_save_study', {}, 'study', true)).toBeNull();
    expect(unattendedBlock('update_save_study', {}, 'schedule', true)).toMatch(
      /Recusado/,
    );
  });

  it('uma instalação aprovada corre o que precisa', () => {
    expect(unattendedBlock('update_run', {}, 'install', true)).toBeNull();
    expect(
      unattendedBlock(
        'server_run_command',
        { command: 'apt upgrade -y' },
        'install',
        true,
      ),
    ).toBeNull();
  });

  it('num disparo, só leituras e reiniciar um serviço', () => {
    expect(unattendedCommandAllowed('systemctl status nginx')).toBe(true);
    expect(
      unattendedCommandAllowed('pct exec 210 -- systemctl restart adguardhome'),
    ).toBe(true);
    expect(unattendedCommandAllowed('systemctl restart nginx; rm -rf /')).toBe(
      false,
    );
    expect(unattendedCommandAllowed('reboot')).toBe(false);
    expect(unattendedCommandAllowed('pct start 210')).toBe(true);
    expect(unattendedCommandAllowed('qm reboot 105')).toBe(true);
    expect(
      unattendedCommandAllowed('pct exec 210 -- docker restart immich_server'),
    ).toBe(true);
    expect(unattendedCommandAllowed('pct destroy 210')).toBe(false);
    expect(
      unattendedCommandAllowed('cat /etc/hostname\nrm -rf /var/lib/x'),
    ).toBe(false);
    expect(unattendedCommandAllowed('systemctl start poweroff.target')).toBe(
      false,
    );
    expect(
      unattendedCommandAllowed('pct exec 210 -- systemctl start rescue.target'),
    ).toBe(false);
    expect(
      unattendedBlock('pve_guest_power', { action: 'start' }, 'schedule', true),
    ).toBeNull();
    expect(
      unattendedBlock('pve_guest_power', { action: 'stop' }, 'schedule', true),
    ).toMatch(/Recusado/);
    expect(
      unattendedBlock(
        'server_run_command',
        { command: 'pct stop 210' },
        'schedule',
        true,
      ),
    ).toMatch(/Recusado/);
  });
});
