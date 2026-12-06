/**
 * As operações do nó "Home Assistant": uma por rota da API do HA que o MyHomeLab conhece
 * (REST e WebSocket). As "write" mudam alguma coisa no HA e não correm a sério num
 * "Testar passo" simulado.
 */
export const HA_OPERATIONS = {
  'states.list': { label: 'Ler entidades', write: false },
  'state.get': { label: 'Ler uma entidade', write: false },
  'history.get': { label: 'Histórico', write: false },
  'logbook.get': { label: 'Diário (logbook)', write: false },
  'statistics.get': { label: 'Estatísticas', write: false },
  'template.render': { label: 'Correr um template', write: false },
  'calendar.events': { label: 'Eventos do calendário', write: false },
  'camera.snapshot': { label: 'Imagem de uma câmara', write: false },
  'services.list': { label: 'Ver os serviços', write: false },
  'service.call': { label: 'Chamar um serviço', write: true },
  'event.fire': { label: 'Disparar um evento', write: true },
  'config.get': { label: 'Ler uma automação, script ou cena', write: false },
  'config.save': { label: 'Gravar uma automação, script ou cena', write: true },
  'config.delete': {
    label: 'Apagar uma automação, script ou cena',
    write: true,
  },
  'config.check': { label: 'Verificar a configuração', write: false },
  'registries.list': {
    label: 'Ver entidades, dispositivos ou áreas',
    write: false,
  },
  'entity.update': { label: 'Mudar uma entidade', write: true },
  'device.update': { label: 'Mudar um dispositivo', write: true },
  'dashboard.get': { label: 'Ler um dashboard', write: false },
  'info.get': { label: 'Informação do Home Assistant', write: false },
  'user.current': { label: 'O utilizador do token', write: false },
  'systemLog.list': { label: 'Erros do registo', write: false },
  'errorLog.get': { label: 'Registo de erros completo', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
  'addons.list': { label: 'Ver as apps (add-ons)', write: false },
  'addon.info': { label: 'Ficha de uma app (add-on)', write: false },
  'addon.logs': { label: 'Registo de uma app (add-on)', write: false },
  'host.info': { label: 'Informação da máquina', write: false },
  'backups.list': { label: 'Ver os backups', write: false },
  'backupAgents.list': { label: 'Onde se guardam os backups', write: false },
  'backup.generate': { label: 'Fazer um backup', write: true },
  'backup.delete': { label: 'Apagar um backup', write: true },
  'backup.restore': { label: 'Repor um backup', write: true },
} as const;

export type HaOperation = keyof typeof HA_OPERATIONS;

export const haOperation = (operation: unknown) =>
  HA_OPERATIONS[operation as HaOperation] as
    (typeof HA_OPERATIONS)[HaOperation] | undefined;
