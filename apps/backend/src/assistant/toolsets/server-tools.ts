import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import { ProxmoxConnection } from 'src/proxmox/proxmox.client';
import {
  listServers,
  listProxmoxGuests,
  getProxmoxGuestStatus,
  checkServiceStatus,
} from '../tools/serverStatus';
import {
  checkServiceMonitor,
  listNotifications,
  listServiceMonitors,
} from '../tools/serviceMonitorTools';
import { diskHealth } from '../tools/diskHealthTools';

const SERVER_SCHEMA = {
  type: 'string' as const,
  description:
    'Nome do servidor, como aparece em list_servers. Omite para usar todos.',
};

// As definições das ferramentas são fixas (o caching vive do prefixo igual); o que
// muda por utilizador — os servidores — só entra pelos handlers.
export function buildServerTools(
  servers: ProxmoxConnection[],
  context: AgentContext,
): AgentTool[] {
  const { isAdmin, userId } = context;

  return [
    {
      name: 'list_service_monitors',
      description:
        'Lista os serviços do utilizador: estado (online/em baixo, do último ping de um workflow ' +
        'ou teste), endereço, última verificação, latência, erro, servidor e máquina associados.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => listServiceMonitors(context.serviceMonitors, userId),
    },
    {
      name: 'check_service_monitor',
      description:
        'Testa agora um serviço, pelo nome, e devolve o resultado. Guarda o estado novo (como o ' +
        'botão Testar da app), sem abrir nem fechar avisos: esses são dos workflows.',
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'O nome do serviço, ex: "Forgejo".',
          },
        },
        required: ['name'],
      },
      handler: (input: { name: string }) =>
        checkServiceMonitor(context.serviceMonitors, userId, input.name),
    },
    {
      name: 'list_notifications',
      description:
        'Lista os alertas (notificações) do utilizador: serviços em baixo, máquinas que ' +
        'desapareceram e atualizações disponíveis. Por omissão só os ativos.',
      inputSchema: {
        type: 'object',
        properties: {
          include_resolved: {
            type: 'boolean',
            description:
              'Incluir também os alertas já resolvidos (histórico recente).',
          },
        },
      },
      handler: (input: { include_resolved?: boolean }) =>
        listNotifications(
          context.notifications,
          userId,
          Boolean(input?.include_resolved),
        ),
    },
    {
      name: 'disk_health',
      description:
        'Saúde dos discos físicos de todos os servidores Proxmox do utilizador: SMART, vida ' +
        'restante dos SSD/NVMe, temperatura, setores realocados e pendentes, pools ZFS, e o ' +
        'que precisa de atenção. Lê na hora.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => diskHealth(context.diskHealth, userId),
    },
    {
      name: 'list_servers',
      description:
        'Lista os servidores Proxmox que o utilizador configurou, com nome, endereço e id (o id serve para ligar documentos ao servidor: type SERVER).',
      inputSchema: { type: 'object', properties: {} },
      handler: () => Promise.resolve(listServers(servers)),
    },
    {
      name: 'list_proxmox_guests',
      description:
        'Lista as VMs e containers (LXC) de um servidor Proxmox, ou de todos, com o ' +
        'estado atual (running/stopped) e o nó.',
      inputSchema: {
        type: 'object',
        properties: { server: SERVER_SCHEMA },
      },
      handler: async (input: { server?: string }) =>
        listProxmoxGuests(servers, input?.server),
    },
    {
      name: 'get_guest_status',
      description:
        'Verifica o estado e uso de recursos (memória, CPU) de uma VM ou container pelo ' +
        'nome. Procura em todos os servidores, a não ser que digas qual.',
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description:
              "Nome (ou parte do nome) da VM/container, ex: 'immich'.",
          },
          server: SERVER_SCHEMA,
        },
        required: ['name'],
      },
      handler: async (input: { name: string; server?: string }) =>
        getProxmoxGuestStatus(servers, input.name, input.server),
    },
    {
      name: 'check_service_status',
      description: 'Verifica se um serviço web num URL está a responder.',
      inputSchema: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'O URL a testar, ex: https://nextcloud.exemplo.com',
          },
        },
        required: ['url'],
      },
      // Testar um URL faz o servidor do MyHomeLab pedir o que lhe disserem dentro da
      // rede de casa — fica para os administradores.
      handler: async (input: { url: string }) =>
        isAdmin
          ? checkServiceStatus(input.url)
          : 'Só um administrador pode testar URLs. Diz isso ao utilizador.',
    },
  ];
}
