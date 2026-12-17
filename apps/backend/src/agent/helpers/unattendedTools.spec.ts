import {
  chatCardNeeded,
  unattendedBlock,
  unattendedCommandAllowed,
} from './unattendedTools';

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

  it('marca eventos sozinho, mas convites por email só com ele a ver', () => {
    expect(
      unattendedBlock('calendar_create', { title: 'x' }, 'schedule', true),
    ).toBeNull();
    expect(
      unattendedBlock(
        'calendar_update',
        { event: 'x', notify_guests: true },
        'schedule',
        true,
      ),
    ).toMatch(/.+/);
    expect(
      unattendedBlock(
        'calendar_create',
        { title: 'x', notify_guests: true },
        'chat',
        true,
      ),
    ).toBeNull();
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

describe('um workflow corre com menos do que um disparo', () => {
  it('não escreve documentos dos agentes, não cria disparos nem reinicia', () => {
    for (const tool of ['docs_write', 'schedule_create', 'pve_guest_power']) {
      expect(unattendedBlock(tool, {}, 'workflow', true)).toMatch(/Recusado/);
    }
    expect(
      unattendedBlock(
        'server_run_command',
        { command: 'systemctl restart nginx' },
        'workflow',
        true,
      ),
    ).toMatch(/Recusado/);
    expect(unattendedBlock('board_comment', {}, 'workflow', true)).toBeNull();
    expect(unattendedBlock('docs_log', {}, 'workflow', true)).toBeNull();
  });

  it('com "Pode instalar" ligado, instala sem perguntar', () => {
    for (const tool of ['update_run', 'update_prepare', 'ha_update_install']) {
      expect(unattendedBlock(tool, {}, 'workflow', true)).toMatch(/Recusado/);
      expect(unattendedBlock(tool, {}, 'workflow', true, true)).toBeNull();
      // Um disparo com "Pode instalar" também (o update_run só corre as de Ready to update).
      expect(unattendedBlock(tool, {}, 'schedule', true)).toMatch(/Recusado/);
      expect(unattendedBlock(tool, {}, 'schedule', true, true)).toBeNull();
      expect(unattendedBlock(tool, {}, 'study', true, true)).toMatch(
        /Recusado/,
      );
    }
    expect(
      unattendedBlock(
        'pve_guest_power',
        { action: 'stop' },
        'workflow',
        true,
        true,
      ),
    ).toMatch(/Recusado/);
  });
});

describe('no chat, o que apaga ou não se desfaz pede um cartão', () => {
  it('apagar, repor, reiniciar o router e SQL que escreve', () => {
    for (const tool of [
      'trash_email',
      'pve_delete_snapshot',
      'pve_rollback_snapshot',
      'infisical_secret_delete',
      'vaultwarden_delete_user',
      'nginx_proxy_manager_delete_host',
      'tplink_router_reboot',
      'ha_delete_config',
      'postgres_execute',
    ]) {
      expect(chatCardNeeded(tool, {}, 'chat')).toContain(tool);
    }
  });

  it('comandos que alteram sim, leituras não', () => {
    expect(
      chatCardNeeded('server_run_command', { command: 'df -h' }, 'chat'),
    ).toBeNull();
    expect(
      chatCardNeeded(
        'server_run_command',
        { command: 'systemctl restart nginx' },
        'chat',
      ),
    ).toContain('systemctl restart nginx');
    expect(
      chatCardNeeded(
        'server_run_command',
        { command: 'df -h\nrm -rf /x' },
        'chat',
      ),
    ).not.toBeNull();
  });

  it('o que já tem o seu sim e as escritas normais não levam cartão', () => {
    for (const tool of [
      'send_email_draft',
      'create_agent',
      'approval_decide',
      'todo_create',
    ]) {
      expect(chatCardNeeded(tool, {}, 'chat')).toBeNull();
    }
  });

  it('sem ele a ver quem trava é o unattendedBlock', () => {
    expect(chatCardNeeded('trash_email', {}, 'schedule')).toBeNull();
  });

  it('o cartão não mostra o valor de um segredo', () => {
    expect(
      chatCardNeeded(
        'infisical_secret_delete',
        { key: 'DB_PASSWORD', value: 'hunter2' },
        'chat',
      ),
    ).not.toContain('hunter2');
  });
});

describe('cartões por ação (auditoria: apagar, desligar e expor sem sim)', () => {
  it.each([
    [
      'vaultwarden_user_action',
      { user: 'a@example.com', action: 'remove_2fa' },
    ],
    ['jellyfin_user_manage', { user: 'x', action: 'delete' }],
    ['dispatcharr_recordings', { action: 'delete', id: 3 }],
    ['adguard_set_domain_rule', { domain: 'example.com', action: 'remove' }],
    ['adguard_manage_filter', { action: 'disable', url: 'x' }],
    ['adguard_manage_rewrite', { action: 'delete', domain: 'a.test' }],
    ['adguard_set_protection', { enabled: false }],
    ['tplink_router_reservation', { action: 'delete', device: 'x' }],
    ['tplink_router_port_forward', { action: 'add', external_port: '22' }],
    ['tplink_router_access_control', { mode: 'whitelist' }],
    ['tplink_router_wifi_set', { network: 'main', band: '5g', enabled: false }],
    ['health_change', { action: 'delete', kind: 'workout', id: 'w1' }],
    ['pve_guest_power', { guest: '101', action: 'stop' }],
    ['pve_guest_power', { guest: '101', action: 'shutdown' }],
    ['pve_set_resources', { guest: '101', disk_grow_gb: 10 }],
    ['nginx_proxy_manager_update_host', { host: '3' }],
    ['nginx_proxy_manager_toggle_host', { host: '3', enabled: false }],
    ['ha_call_service', { domain: 'hassio', service: 'addon_uninstall' }],
    ['ha_call_service', { domain: 'homeassistant', service: 'stop' }],
    ['ha_call_service', { domain: 'recorder', service: 'purge' }],
    ['ha_call_service', { domain: 'lock', service: 'unlock' }],
    ['postgres_cancel', { pid: 1, terminate: true }],
    ['clickhouse_kill', { queryId: 'q' }],
    ['trek_write', { tool: 'delete_trip', confirm: true }],
    ['immich_set_settings', { changes: {}, confirm: true }],
    ['paperless_bulk_edit', { documents: [1], confirm: true }],
    ['paperless_set_settings', { changes: {}, confirm: true }],
    ['stirling_set_settings', { settings: {}, confirm: true }],
    ['update_run', { update: 'forgejo' }],
    ['workflow_run', { workflow: 'w' }],
    ['workflow_create_from_template', { template: 'proxmox-install' }],
    ['workflow_update', { workflow: 'w', enabled: true }],
  ])('%s %j pede cartão no chat', (tool, input) => {
    expect(chatCardNeeded(tool, input, 'chat')).toContain(tool);
  });

  it.each([
    ['vaultwarden_user_action', { user: 'a', action: 'enable' }],
    ['adguard_set_domain_rule', { domain: 'example.com', action: 'block' }],
    ['pve_guest_power', { guest: '101', action: 'start' }],
    ['pve_set_resources', { guest: '101', cores: 2 }],
    ['ha_call_service', { domain: 'light', service: 'turn_on' }],
    ['ha_call_service', { domain: 'hassio', service: 'addon_restart' }],
    ['postgres_cancel', { pid: 1 }],
    ['immich_set_settings', { changes: {} }],
    ['trek_write', { tool: 'create_trip' }],
    ['workflow_update', { workflow: 'w', name: 'x' }],
  ])('%s %j corre sem cartão', (tool, input) => {
    expect(chatCardNeeded(tool, input, 'chat')).toBeNull();
  });

  it('um workflow que envia ou apaga emails pede cartão e diz que passos', () => {
    const nodes = [
      { id: 'q', type: 'trigger', name: 'Quando', config: { mode: 'manual' } },
      {
        id: 'e',
        type: 'gmail',
        name: 'Enviar',
        config: { operation: 'message.send' },
      },
      {
        id: 'l',
        type: 'gmail',
        name: 'Lixo',
        config: { operation: 'message.trash' },
      },
    ];
    const card = chatCardNeeded(
      'workflow_create',
      { name: 'x', nodes },
      'chat',
    );
    expect(card).toContain('Enviar (gmail message.send)');
    expect(card).toContain('Lixo (gmail message.trash)');
    expect(
      chatCardNeeded(
        'workflow_create',
        {
          name: 'x',
          nodes: [
            nodes[0],
            {
              id: 'r',
              type: 'gmail',
              name: 'Ler',
              config: { operation: 'message.getMany' },
            },
          ],
        },
        'chat',
      ),
    ).toBeNull();
  });

  it('o cartão tira segredos do que mostra', () => {
    expect(
      chatCardNeeded(
        'nginx_proxy_manager_update_host',
        { host: '3', changes: { password: 'hunter2hunter2' } },
        'chat',
      ),
    ).not.toContain('hunter2');
  });
});
