import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';

const HOUSE = {
  type: 'string' as const,
  description: 'A casa: o nome (ex.: "Casa de Lisboa") ou o id.',
};

interface ToolInput {
  house?: string;
  nodes?: unknown[];
  edges?: unknown[];
  request?: string;
}

const failure = (error: unknown) =>
  `Não deu: ${error instanceof Error ? error.message : String(error)}`;

/**
 * O diagrama da estrutura de cada casa (Casa e lab → Estrutura): ler, mudar a pedido dele
 * e pedir à IA que o refaça. As regras do desenho estão no documento "Como desenhar a
 * estrutura", que ele muda à vontade.
 */
export function buildStructureTools(context: AgentContext): AgentTool[] {
  const { structure, userId } = context;
  return [
    {
      name: 'structure_get',
      description:
        'O diagrama da estrutura de uma casa (página Estrutura): as divisões, o que existe na casa (servidores e CT/VM, routers, apps), o diagrama atual (caixas e ligações, com as posições) e as regras de desenho dele. Lê antes de mudar.',
      inputSchema: {
        type: 'object',
        properties: { house: HOUSE },
        required: ['house'],
      },
      handler: async (input: ToolInput) => {
        try {
          const house = await structure.house(userId, input.house ?? '');
          const [inventory, diagram, guide] = await Promise.all([
            structure.inventory(userId, house.id),
            structure.diagram(house.id),
            structure.guide(userId),
          ]);
          return [
            `Casa «${house.name}» (${house.id}).`,
            `REGRAS (documento ${guide.id}):\n${guide.content}`,
            `O QUE EXISTE:\n${JSON.stringify(inventory)}`,
            `DIAGRAMA:\n${JSON.stringify(diagram)}`,
          ].join('\n\n');
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'structure_save',
      description:
        'Grava o diagrama de uma casa tal como fica, a pedido dele (mover, renomear, juntar uma caixa ou uma ligação, tirar algo). Manda o diagrama TODO (o de structure_get, com as mudanças): o que deixares de fora sai. Caixas: { id, kind (internet|router|extender|switch|server|guest|app|database|device|custom), label, detail?, roomId?, ref?: { type: server|guest|router|app|database|device, id } (database: "<id da app>:<nome da base>", as bases que a app tem no inventário), x?, y?, statusFrom? (de onde vem o estado verde/vermelho: manda como veio) }; ligações: { id?, source, target, kind? (wan|lan|wifi|mesh|runs), label? }. O que é novo fica marcado como dele (a IA não o tira quando refaz). Um ref que não existe na casa é ignorado.',
      inputSchema: {
        type: 'object',
        properties: {
          house: HOUSE,
          nodes: { type: 'array', items: { type: 'object' } },
          edges: { type: 'array', items: { type: 'object' } },
        },
        required: ['house', 'nodes', 'edges'],
      },
      handler: async (input: ToolInput) => {
        try {
          const saved = await structure.save(
            userId,
            input.house ?? '',
            { nodes: input.nodes, edges: input.edges },
            { from: 'user' },
          );
          return `Gravado: ${saved.nodes.length} caixas e ${saved.edges.length} ligações. Ele vê-o em Casa e lab → Estrutura.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'structure_generate',
      description:
        'Pede à IA que redesenhe o diagrama de uma casa a partir do que existe e das regras dele (o mesmo que o botão "Pedir à IA"); espera e diz como ficou. O que ele pôs à mão fica. Usa request para o que ele quer diferente desta vez (ex.: "põe os dispositivos da rede Wi-Fi"). Gasta IA: só quando ele pede.',
      inputSchema: {
        type: 'object',
        properties: {
          house: HOUSE,
          request: {
            type: 'string',
            description: 'O que ele quer diferente desta vez (opcional).',
          },
        },
        required: ['house'],
      },
      handler: async (input: ToolInput) => {
        try {
          const diagram = await structure.generateAndWait(
            userId,
            input.house ?? '',
            input.request,
          );
          return `Feito: ${diagram.nodes.length} caixas e ${diagram.edges.length} ligações. Ele vê-o em Casa e lab → Estrutura.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
  ];
}
