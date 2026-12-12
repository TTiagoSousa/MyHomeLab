import { Diagram, StructureInventory } from '../structure.types';

export const GENERATION_SYSTEM = `Desenhas o diagrama da estrutura de uma casa de um home lab: como as coisas estão montadas (Internet, routers, extensores, servidores, CT/VM, apps). Escreves em português europeu.

Recebes as REGRAS do utilizador (segue-as sempre; ganham a qualquer hábito teu), o INVENTÁRIO (o que existe de verdade, lido do MyHomeLab), o DIAGRAMA ATUAL e, às vezes, um PEDIDO.

Respondes só com um objeto JSON, sem texto à volta:
{ "nodes": [{ "id", "kind", "label", "detail"?, "roomId"?, "ref"? }], "edges": [{ "source", "target", "kind"?, "label"? }] }

- kind das caixas: internet, router, extender, switch, server, guest, app, device, custom.
- ref liga a caixa ao que existe: { "type": "server", "id": <id do servidor> } · { "type": "guest", "id": "<id do servidor>:<vmid>" } · { "type": "router", "id": <id do router> } · { "type": "app", "id": <id da app> } · { "type": "device", "id": <mac> }. Tudo o que está no inventário leva ref; nunca inventes ids nem coisas que não estão lá. Caixas sem ref (a Internet, um switch que as regras ou o pedido digam) usam kind internet, switch ou custom e um id curto à tua escolha.
- O id de uma caixa com ref pode ser qualquer um teu: as ligações usam esses ids.
- roomId: o id da divisão (do inventário) onde a coisa está; um CT/VM e as apps ficam na divisão do servidor delas; sem divisão no inventário, roomId fica null.
- A casa e as divisões não são caixas: a página desenha-as como molduras a partir do roomId. Nunca cries caixas (nem setas) para a casa ou para uma divisão.
- Cada app ligada é uma caixa por baixo do CT/VM onde corre (ligação runs), com o endereço dela (o host) no detalhe.
- kind das ligações: wan, lan, wifi, mesh, runs.
- Não dês posições: a página arruma. As caixas marcadas manual no diagrama atual são do utilizador: ficam sempre, não as repitas nem lhes mudes nada, mas podes ligar-te a elas pelo id.
- Um servidor com erro no inventário entra na mesma (sem CT/VM), com o erro curto no detalhe.`;

export function generationPrompt(input: {
  inventory: StructureInventory;
  guide: string;
  current: Diagram;
  request?: string;
}): string {
  const current = input.current.nodes.length
    ? JSON.stringify({
        nodes: input.current.nodes.map(({ x: _x, y: _y, ...node }) => node),
        edges: input.current.edges,
      })
    : '(ainda não há diagrama)';
  return [
    `REGRAS:\n${input.guide.trim() || '(sem regras escritas: usa o bom senso)'}`,
    `INVENTÁRIO:\n${JSON.stringify(input.inventory)}`,
    `DIAGRAMA ATUAL:\n${current}`,
    input.request?.trim() ? `PEDIDO:\n${input.request.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
