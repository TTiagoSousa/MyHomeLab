import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import { DocKind } from 'src/generated/prisma/client/client';
import { lisbonStamp } from 'src/utils/lisbonTime';
import {
  HELPER_DOMAINS,
  KeepCopy,
  configFlow,
  getDashboard,
  haBackups,
  hacs,
  hacsList,
  history,
  listDashboards,
  listHelpers,
  listRegistry,
  manageDashboard,
  manageHelper,
  manageIntegration,
  manageRegistry,
  renderTemplate,
  saveDashboard,
  updateDevice,
  websocketCommand,
} from '../tools/homeAssistantAdminTools';
import {
  HomeAssistantTarget,
  callService,
  deleteConfig,
  getConfig,
  getEntity,
  homeAssistantTarget,
  listConfigs,
  listEntities,
  listServices,
  listUpdates,
  overview,
  saveConfig,
  systemLog,
  updateEntity,
} from '../tools/homeAssistantTools';

const ACCOUNT = {
  type: 'string' as const,
  description: 'O Home Assistant (nome ou endereço). Omite quando só há um.',
};

const KIND = {
  type: 'string' as const,
  enum: ['automation', 'script', 'scene'],
  description: 'automation, script ou scene.',
};

const ENTITY_ID = {
  type: 'string' as const,
  description: 'O id da entidade, ex.: light.sala.',
};

// As definições são fixas (a cache vive do prefixo igual); a conta e o token só
// entram nos handlers, que leem apenas as contas deste utilizador.
export function buildHomeAssistantTools(context: AgentContext): AgentTool[] {
  const run =
    <T>(work: (target: HomeAssistantTarget, input: T) => Promise<string>) =>
    async (input: T & { account?: string }) => {
      const target = await homeAssistantTarget(
        context.connectedAccountRepository,
        context.userId,
        input.account,
      );
      return typeof target === 'string' ? target : work(target, input);
    };

  // A configuração antes de a mudar fica num registo (um por dashboard, a última cópia).
  const keepCopy: KeepCopy = async (title, config) => {
    const found = await context.docs.findForAgent(context.userId, title);
    const current =
      typeof found !== 'string' && found.kind === DocKind.LOG ? found.id : null;
    const doc = await context.docs.writeLog(
      context.userId,
      current,
      {
        title,
        summary:
          'A última configuração antes de o agente a mudar, para se poder desfazer.',
        content: `# ${title}\n\nComo estava a ${lisbonStamp(new Date())}, antes da última mudança. Para desfazer, grava isto de volta com ha_save_dashboard.\n\n\`\`\`json\n${JSON.stringify(config, null, 2)}\n\`\`\`\n`,
      },
      { kind: 'agent', key: context.agentKey ?? 'smarthome' },
    );
    return doc.id;
  };

  return [
    {
      name: 'ha_overview',
      description:
        'Resumo do Home Assistant: versão, quantas entidades há por domínio, as áreas (com o id) e as atualizações por instalar. Bom ponto de partida.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run((target) => overview(target)),
    },
    {
      name: 'ha_list_updates',
      description:
        'As atualizações dentro do Home Assistant, separadas: o sistema (Core, Supervisor, OS), os add-ons, os repositórios do HACS, o firmware dos dispositivos e outras integrações — com a versão instalada e a nova, as notas e se atualiza sozinha. Só leitura: não instala nada.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          all: {
            type: 'boolean',
            description: 'true para ver também as que estão em dia.',
          },
        },
      },
      handler: run((target, input: { all?: boolean }) =>
        listUpdates(target, input.all),
      ),
    },
    {
      name: 'ha_list_entities',
      description:
        'Lista entidades com o estado, a área e se estão desativadas ou ocultas. Filtra por domínio (light, switch, sensor…), área e/ou texto no id ou no nome.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          domain: {
            type: 'string',
            description: 'Ex.: light, sensor, climate.',
          },
          area: { type: 'string', description: 'O nome ou o id da área.' },
          search: { type: 'string', description: 'Texto no id ou no nome.' },
          limit: {
            type: 'integer',
            description: 'Quantas (1 a 300, 100 por omissão).',
          },
        },
      },
      handler: run(listEntities),
    },
    {
      name: 'ha_get_entity',
      description:
        'Abre uma entidade: estado, atributos, dispositivo e o registo (nome, ícone, área, integração, desativada/oculta).',
      inputSchema: {
        type: 'object',
        properties: { account: ACCOUNT, entity_id: ENTITY_ID },
        required: ['entity_id'],
      },
      handler: run(getEntity),
    },
    {
      name: 'ha_list_services',
      description:
        'Os serviços (ações) de um domínio e os campos que aceitam, ex.: light → turn_on com brightness_pct, color_name….',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          domain: {
            type: 'string',
            description: 'Ex.: light, climate, script.',
          },
        },
        required: ['domain'],
      },
      handler: run(listServices),
    },
    {
      name: 'ha_call_service',
      description:
        'Chama um serviço do Home Assistant: ligar/desligar, mudar o termóstato, correr um script (script.turn_on ou script.<id>), disparar uma automação (automation.trigger), ativar uma cena, recarregar, etc.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          domain: { type: 'string', description: 'Ex.: light.' },
          service: { type: 'string', description: 'Ex.: turn_on.' },
          entity_id: {
            description: 'Uma entidade ou uma lista delas.',
            anyOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
          },
          data: {
            type: 'object',
            description:
              'Os outros campos do serviço, ex.: {"brightness_pct": 40}.',
          },
          return_response: {
            type: 'boolean',
            description:
              'true para serviços que devolvem dados (ex.: weather.get_forecasts, calendar.get_events).',
          },
        },
        required: ['domain', 'service'],
      },
      handler: run(callService),
    },
    {
      name: 'ha_update_install',
      description:
        'Só para as atualizações do Home Assistant (sem controlar a casa): install instala uma entidade update.* (backup true só onde a entidade o aceita, como nos add-ons e no OS); check_config valida a configuração; restart reinicia o Home Assistant (só quando a atualização o pede, depois do check_config).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: {
            type: 'string',
            enum: ['install', 'check_config', 'restart'],
          },
          entity_id: {
            type: 'string',
            description:
              'Em install: a entidade da atualização, ex.: update.mushroom_update.',
          },
          backup: {
            type: 'boolean',
            description: 'Em install: true para o HA guardar uma cópia antes.',
          },
        },
        required: ['action'],
      },
      handler: run(
        (
          target,
          input: {
            action: 'install' | 'check_config' | 'restart';
            entity_id?: string;
            backup?: boolean;
          },
        ) => {
          if (input.action !== 'install') {
            return callService(target, {
              domain: 'homeassistant',
              service: input.action,
            });
          }
          const entity = input.entity_id?.trim() ?? '';
          if (!entity.startsWith('update.')) {
            return Promise.resolve(
              'Recusado: install só aceita uma entidade update.* (a da atualização).',
            );
          }
          return callService(target, {
            domain: 'update',
            service: 'install',
            entity_id: entity,
            data: input.backup ? { backup: true } : undefined,
          });
        },
      ),
    },
    {
      name: 'ha_list_configs',
      description:
        'Lista as automações, os scripts ou as cenas: entidade, nome, estado, o id da configuração e a última vez que correram.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: KIND,
          search: { type: 'string', description: 'Texto no id ou no nome.' },
        },
        required: ['kind'],
      },
      handler: run(listConfigs),
    },
    {
      name: 'ha_get_config',
      description:
        'A configuração completa (o YAML, em JSON) de uma automação, script ou cena, pelo id da configuração (o de ha_list_configs).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: KIND,
          id: { type: 'string', description: 'O id da configuração.' },
        },
        required: ['kind', 'id'],
      },
      handler: run(getConfig),
    },
    {
      name: 'ha_save_config',
      description:
        'Cria ou substitui uma automação, script ou cena. Sem id cria uma nova; com id substitui a configuração TODA (lê-a antes com ha_get_config e manda-a completa). O HA valida, grava e recarrega; devolve a versão anterior para se poder desfazer.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: KIND,
          id: {
            type: 'string',
            description:
              'O id a substituir. Omite para criar (num script novo, o id sai do alias, ex.: "Boa noite" → script.boa_noite).',
          },
          config: {
            type: 'object',
            description:
              'A configuração no formato do HA em JSON. Automação: {"alias","description","mode","triggers":[…],"conditions":[…],"actions":[…]}. Script: {"alias","mode","sequence":[…]}. Cena: {"name","entities":{…}}.',
          },
        },
        required: ['kind', 'config'],
      },
      handler: run(saveConfig),
    },
    {
      name: 'ha_delete_config',
      description:
        'Apaga uma automação, script ou cena (pelo id da configuração). Devolve a configuração apagada.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: KIND,
          id: { type: 'string', description: 'O id da configuração.' },
        },
        required: ['kind', 'id'],
      },
      handler: run(deleteConfig),
    },
    {
      name: 'ha_update_entity',
      description:
        'Muda o registo de uma entidade: nome, ícone, área, id da entidade, ativar/desativar e mostrar/ocultar. Só o que passares muda; nome ou ícone vazios voltam ao de origem, área vazia volta à do dispositivo.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          entity_id: ENTITY_ID,
          name: { type: 'string', description: 'O nome a mostrar.' },
          icon: { type: 'string', description: 'Ex.: mdi:lamp.' },
          area: { type: 'string', description: 'O nome ou o id da área.' },
          new_entity_id: {
            type: 'string',
            description:
              'O novo id, do mesmo domínio (ex.: light.candeeiro_sala).',
          },
          enabled: { type: 'boolean' },
          visible: { type: 'boolean' },
        },
        required: ['entity_id'],
      },
      handler: run(updateEntity),
    },
    {
      name: 'ha_system_log',
      description:
        'Os erros e avisos mais recentes do registo do Home Assistant (para perceber porque algo falhou).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          limit: {
            type: 'integer',
            description: 'Quantos (até 50, 20 por omissão).',
          },
        },
      },
      handler: run(systemLog),
    },
    {
      name: 'ha_list_dashboards',
      description:
        'Os dashboards (painéis) do Home Assistant: título, url_path, id, modo, se estão na barra lateral; e os recursos carregados (cartões personalizados, ex.: os do HACS).',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run((target) => listDashboards(target)),
    },
    {
      name: 'ha_get_dashboard',
      description:
        'A configuração completa de um dashboard (o que está no editor de configuração bruta, em JSON): views, cards, badges.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          url_path: {
            type: 'string',
            description: 'O url_path do dashboard. Omite para o principal.',
          },
        },
      },
      handler: run(getDashboard),
    },
    {
      name: 'ha_save_dashboard',
      description:
        'Grava a configuração TODA de um dashboard (substitui o que lá está): lê-o antes com ha_get_dashboard, muda o que é preciso e manda-o completo. A versão anterior fica num registo dos Documentos para se poder desfazer.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          url_path: {
            type: 'string',
            description: 'O url_path do dashboard. Omite para o principal.',
          },
          config: {
            type: 'object',
            description:
              'A configuração em JSON: {"title", "views": [{"title", "path", "icon", "type": "sections", "sections": [{"type": "grid", "cards": [...]}], "badges": [...]}]}. Usa entidades que existem.',
          },
        },
        required: ['config'],
      },
      handler: run(
        (
          target,
          input: { url_path?: string; config: Record<string, unknown> },
        ) => saveDashboard(target, input, keepCopy),
      ),
    },
    {
      name: 'ha_manage_dashboard',
      description:
        'Cria, muda (título, ícone, barra lateral, só admin) ou apaga um dashboard; e carrega ou retira recursos (o JavaScript de cartões personalizados). Ao apagar, a configuração fica num registo.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: {
            type: 'string',
            enum: [
              'create',
              'update',
              'delete',
              'add_resource',
              'remove_resource',
            ],
          },
          dashboard: {
            type: 'string',
            description: 'Em update/delete: o id, o url_path ou o título.',
          },
          url_path: {
            type: 'string',
            description:
              'Em create: o endereço, com um hífen (ex.: "casa-tablet").',
          },
          title: { type: 'string' },
          icon: { type: 'string', description: 'Ex.: mdi:tablet.' },
          show_in_sidebar: { type: 'boolean' },
          require_admin: { type: 'boolean' },
          resource_url: {
            type: 'string',
            description:
              'Em add_resource: ex.: /hacsfiles/button-card/button-card.js.',
          },
          resource_type: { type: 'string', enum: ['module', 'js', 'css'] },
          resource_id: {
            type: 'string',
            description: 'Em remove_resource (vê-o em ha_list_dashboards).',
          },
        },
        required: ['action'],
      },
      handler: run((target, input: Parameters<typeof manageDashboard>[1]) =>
        manageDashboard(target, input, keepCopy),
      ),
    },
    {
      name: 'ha_list_registry',
      description:
        'Lista áreas (com o piso), pisos, etiquetas, dispositivos (fabricante, modelo, área) ou integrações (o título, o domínio, o entry_id e o estado: loaded, setup_error…).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: {
            type: 'string',
            enum: ['areas', 'floors', 'labels', 'devices', 'integrations'],
          },
          search: { type: 'string', description: 'Texto no nome ou no id.' },
        },
        required: ['kind'],
      },
      handler: run(listRegistry),
    },
    {
      name: 'ha_manage_registry',
      description:
        'Cria, muda ou apaga uma área, um piso ou uma etiqueta. Numa área, floor põe-na num piso (vazio tira-a). Só o que passares muda.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          kind: { type: 'string', enum: ['area', 'floor', 'label'] },
          action: { type: 'string', enum: ['create', 'update', 'delete'] },
          id: {
            type: 'string',
            description: 'Em update/delete: o id ou o nome.',
          },
          name: { type: 'string' },
          icon: { type: 'string', description: 'Ex.: mdi:sofa.' },
          floor: {
            type: 'string',
            description: 'Só em áreas: o piso (nome ou id).',
          },
          level: {
            type: 'integer',
            description: 'Só em pisos: 0 rés-do-chão, 1 primeiro, -1 cave.',
          },
          color: {
            type: 'string',
            description: 'Só em etiquetas: ex.: red, indigo.',
          },
          description: { type: 'string', description: 'Só em etiquetas.' },
          aliases: {
            type: 'array',
            items: { type: 'string' },
            description: 'Outros nomes (para a voz).',
          },
        },
        required: ['kind', 'action'],
      },
      handler: run(manageRegistry),
    },
    {
      name: 'ha_update_device',
      description:
        'Muda um dispositivo: nome, área, etiquetas, ativar/desativar. Nome vazio volta ao de origem; área vazia tira-a. As entidades sem área própria seguem a do dispositivo.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          device: {
            type: 'string',
            description: 'O id ou o nome do dispositivo.',
          },
          name: { type: 'string' },
          area: { type: 'string', description: 'O nome ou o id da área.' },
          enabled: { type: 'boolean' },
          labels: {
            type: 'array',
            items: { type: 'string' },
            description: 'As etiquetas (nomes ou ids); substitui as que tem.',
          },
        },
        required: ['device'],
      },
      handler: run(updateDevice),
    },
    {
      name: 'ha_list_helpers',
      description: `Os helpers criados pela interface (${HELPER_DOMAINS.join(', ')}). Sem domain mostra todos; com domain mostra a configuração completa de cada um.`,
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          domain: { type: 'string', enum: [...HELPER_DOMAINS] },
        },
      },
      handler: run(listHelpers),
    },
    {
      name: 'ha_manage_helper',
      description:
        'Cria, muda ou apaga um helper. Exemplos de config: input_boolean {"name","icon"}; input_number {"name","min","max","step","mode":"slider","unit_of_measurement"}; input_select {"name","options":[...]}; input_text {"name","max"}; input_datetime {"name","has_date","has_time"}; counter {"name","initial","step"}; timer {"name","duration":"00:05:00"}; schedule {"name","monday":[{"from":"07:00:00","to":"09:00:00"}]}. Helpers de template, utility_meter e afins são integrações: usa ha_config_flow.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          domain: { type: 'string', enum: [...HELPER_DOMAINS] },
          action: { type: 'string', enum: ['create', 'update', 'delete'] },
          id: {
            type: 'string',
            description: 'Em update/delete: o id (de ha_list_helpers).',
          },
          config: {
            type: 'object',
            description: 'Em create: tudo; em update: só o que muda.',
          },
        },
        required: ['domain', 'action'],
      },
      handler: run(manageHelper),
    },
    {
      name: 'ha_integration',
      description:
        'Numa integração já instalada: recarregar, ativar, desativar ou remover (remove as entidades e dispositivos dela).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: {
            type: 'string',
            enum: ['reload', 'enable', 'disable', 'delete'],
          },
          entry: {
            type: 'string',
            description:
              'O entry_id ou o título (de ha_list_registry, kind integrations).',
          },
        },
        required: ['action', 'entry'],
      },
      handler: run(manageIntegration),
    },
    {
      name: 'ha_config_flow',
      description:
        'Acrescenta uma integração (ou um helper de template, utility_meter…) como no botão "Adicionar integração", ou afina as opções de uma (flow "options"). start com o handler devolve o primeiro passo e os campos; step manda o user_input e devolve o passo seguinte, até "Ficou criado"; abort cancela. Num menu, manda {"next_step_id": "<opção>"}. Pede ao utilizador o que só ele sabe (passwords, códigos); não inventes.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: { type: 'string', enum: ['start', 'step', 'abort'] },
          flow: {
            type: 'string',
            enum: ['config', 'options'],
            description:
              'config (acrescentar, por omissão) ou options (afinar uma que existe).',
          },
          handler: {
            type: 'string',
            description:
              'Em start: o domínio (ex.: "met", "template") ou, em options, o entry_id/título da integração.',
          },
          flow_id: { type: 'string', description: 'Em step/abort.' },
          user_input: {
            type: 'object',
            description: 'Em step: os campos do passo.',
          },
        },
        required: ['action'],
      },
      handler: run(configFlow),
    },
    {
      name: 'ha_hacs_list',
      description:
        'Os repositórios do HACS (integrações, cartões, temas…): os instalados primeiro, com a versão, e os disponíveis com as estrelas. Procura por texto e categoria.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          search: { type: 'string' },
          category: {
            type: 'string',
            enum: [
              'integration',
              'plugin',
              'theme',
              'template',
              'python_script',
              'appdaemon',
            ],
            description: 'plugin = cartões do dashboard.',
          },
          installed_only: { type: 'boolean' },
        },
      },
      handler: run(hacsList),
    },
    {
      name: 'ha_hacs',
      description:
        'No HACS: install descarrega e instala um repositório (código de terceiros que corre no Home Assistant; as integrações pedem um reinício), remove desinstala, add_repository acrescenta um repositório do GitHub que não está na lista.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: {
            type: 'string',
            enum: ['install', 'remove', 'add_repository'],
          },
          repository: {
            type: 'string',
            description: 'O id, "dono/nome" do GitHub ou o nome.',
          },
          version: {
            type: 'string',
            description: 'Em install: uma versão; omite para a mais recente.',
          },
          category: {
            type: 'string',
            description:
              'Em add_repository: integration, plugin, theme, template, python_script ou appdaemon.',
          },
        },
        required: ['action', 'repository'],
      },
      handler: run(hacs),
    },
    {
      name: 'ha_backups',
      description:
        'Os backups do Home Assistant: list mostra os últimos (data, tamanho, onde estão); create faz um agora, com as definições automáticas dele. Faz um antes de mudanças grandes (HACS, integrações, muitos dashboards).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          action: { type: 'string', enum: ['list', 'create'] },
        },
        required: ['action'],
      },
      handler: run(haBackups),
    },
    {
      name: 'ha_history',
      description:
        'O histórico de estados de até 10 entidades nas últimas horas (até 14 dias): quantas mudanças e as últimas 40 com a hora.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          entity_id: {
            anyOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
          },
          hours: { type: 'integer', description: '24 por omissão.' },
        },
        required: ['entity_id'],
      },
      handler: run(history),
    },
    {
      name: 'ha_render_template',
      description:
        'Avalia um template Jinja no Home Assistant e devolve o resultado: para testar um template antes de o pôr numa automação ou cartão, ou para perguntas que cruzam entidades (ex.: {{ states.light | selectattr("state","eq","on") | map(attribute="entity_id") | list }}).',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          template: { type: 'string' },
        },
        required: ['template'],
      },
      handler: run(renderTemplate),
    },
    {
      name: 'ha_websocket',
      description:
        'Um comando livre da API WebSocket do Home Assistant, para o que as outras ferramentas não fazem (ex.: supervisor/api para add-ons, blueprint/list, config/auth/list, energy/get_prefs). Pede sempre o sim do utilizador. Prefere as ferramentas próprias quando existem.',
      inputSchema: {
        type: 'object',
        properties: {
          account: ACCOUNT,
          type: {
            type: 'string',
            description: 'O tipo do comando, ex.: blueprint/list.',
          },
          data: {
            type: 'object',
            description: 'Os outros campos do comando.',
          },
        },
        required: ['type'],
      },
      handler: run(websocketCommand),
    },
  ];
}
