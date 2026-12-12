/**
 * Os MCP de origem do MyHomeLab (Apps ligadas → MCP do MyHomeLab). Os públicos (sem conta
 * nem chave, só pesquisam) ficam ligados ao agente de viagens (quem tem as trek_*). Os que
 * correm numa máquina dele (selfHosted) nascem desligados e sem endereço, ligados ao Jarvis:
 * ele põe o endereço e liga-os. Criam-se na primeira vez que ele abre a lista. Não se
 * apagam; desligam-se.
 */
export interface BuiltinMcp {
  builtin: string;
  key: string;
  name: string;
  url: string;
  instructions: string;
  /** As ferramentas autorizadas de início (as outras ficam bloqueadas). */
  allowedTools: string[];
  /** Corre numa máquina dele: o endereço é dele e as autorizadas são as de leitura. */
  selfHosted?: boolean;
}

export const BUILTIN_MCPS: BuiltinMcp[] = [
  {
    builtin: 'kiwi',
    key: 'kiwi',
    name: 'Kiwi.com',
    url: 'https://mcp.kiwi.com',
    instructions:
      'Voos de ida ou de ida e volta, com datas flexíveis (±3 dias), passageiros e classe. Cada resultado traz o link para reservar no Kiwi.com.',
    // O feedback-to-devs manda mensagens à equipa deles: fica de fora.
    allowedTools: ['search-flight'],
  },
  {
    builtin: 'trivago',
    key: 'trivago',
    name: 'Trivago',
    url: 'https://mcp.trivago.com/mcp',
    instructions:
      'Hotéis por destino ou perto de um ponto (coordenadas), com o preço do mesmo hotel em vários sites e o link; e a tendência dos preços por mês (uma previsão, não disponibilidade).',
    allowedTools: [
      'trivago-accommodation-search',
      'trivago-accommodation-radius-search',
      'trivago-destination-price-trends',
    ],
  },
  {
    builtin: 'bluepillow',
    key: 'bluepillow',
    name: 'Blue Pillow',
    url: 'https://mcp.b2a.bluepillow.com',
    instructions:
      'Alojamento de todo o tipo (hotéis, apartamentos, B&B, alojamento local) com o preço de cada site de reservas para as datas, quartos que restam, pequeno-almoço e cancelamento grátis. A ordem de origem tem uma parte comercial: para o mais barato usa sort=price_asc. Os links passam pelo Blue Pillow.',
    // O get_anonymous_key pede uma chave ao serviço: fica de fora.
    allowedTools: [
      'search_stays',
      'get_property_details',
      'check_property_availability',
      'resolve_destination',
      'discover_destinations_near',
    ],
  },
  {
    builtin: 'directhotels',
    key: 'directhotels',
    name: 'Direct Hotels',
    url: 'https://www.direct-hotels.com/api/mcp',
    instructions:
      'Hotéis de uma cidade ou zona com o link para reservar no site do próprio hotel, estrelas, nota e serviços (piscina, estacionamento, animais). Não dá preços: serve para achar o site oficial, onde às vezes fica mais barato, e completar o Trivago e o Blue Pillow.',
    // O suggest_hotel manda-lhes uma sugestão de hotel: fica de fora.
    allowedTools: [
      'search_hotels',
      'get_hotel',
      'find_city',
      'check_coverage',
      'search_guides',
      'directory_info',
    ],
  },
  {
    builtin: 'okstays',
    key: 'okstays',
    name: 'OKstays',
    url: 'https://okstays.com/api/mcp',
    instructions:
      'Hotéis ordenados pelo conforto segundo as opiniões dos hóspedes (limpeza, camas, duche, barulho, segurança), comparação entre hotéis e parecidos. Só cobre algumas cidades (em Portugal, Lisboa e Porto: vê com list_cities). Serve para escolher o melhor, não para preços.',
    allowedTools: [
      'search_hotels',
      'get_hotel',
      'list_cities',
      'get_filters',
      'compare_hotels',
      'find_similar_hotels',
      'get_city_overview',
      'plan_trip',
    ],
  },
  {
    builtin: 'nextcloud',
    key: 'nextcloud',
    name: 'Nextcloud',
    url: '',
    selfHosted: true,
    instructions:
      'O Nextcloud dele: ficheiros, notas, calendário, contactos, Deck e Tabelas. Antes de mudar ou apagar alguma coisa diz o que vais fazer.',
    // As de leitura autorizam-se na primeira vez que o servidor responde.
    allowedTools: [],
  },
  {
    builtin: 'forgejo',
    key: 'forgejo',
    name: 'Forgejo',
    url: '',
    selfHosted: true,
    instructions:
      'O Forgejo dele: repositórios, issues, pull requests, ramos, releases e ficheiros. Antes de criar, mudar, fechar ou apagar alguma coisa diz o que vais fazer.',
    allowedTools: [],
  },
];

/** Os nomes que já são de outros MCP dos agentes (as apps e a ponte do MyHomeLab). */
export const RESERVED_MCP_KEYS = [
  'myhomelab',
  'trek',
  'opengym',
  'stirling',
  'gitea_mirror',
  'coolify',
  'gmail',
  'drive',
  'sheets',
  'docs',
];

/** "Kiwi.com" → "kiwi_com": o nome no Claude Code (mcp__<key>__…). */
export const mcpKeyOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'mcp';

export const isReservedMcpKey = (key: string) =>
  RESERVED_MCP_KEYS.some(
    (reserved) => key === reserved || key.startsWith(`${reserved}_`),
  );
