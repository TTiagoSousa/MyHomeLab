import { DocKind } from 'src/generated/prisma/client/client';

/** A etiqueta que marca o documento de regras do diagrama (o título ele pode mudar). */
export const GUIDE_TAG = 'estrutura-diagrama';

/** O documento com as regras do diagrama: a IA segue-o sempre; ele muda-o à vontade. */
export const STRUCTURE_GUIDE = {
  title: 'Como desenhar a estrutura',
  kind: DocKind.RULES,
  tags: ['estrutura', 'rede', GUIDE_TAG],
  summary:
    'As regras que a IA segue ao desenhar o diagrama de cada casa (Casa e lab → Estrutura).',
  links: [],
  content: `# Como desenhar a estrutura

A IA segue estas regras sempre que desenha ou muda o diagrama de uma casa (Casa e lab → Estrutura, ou a pedido no chat). Muda-as à vontade: é assim que o diagrama fica como gostas.

## O que entra
- A Internet, os routers e os extensores da casa, os servidores e os CT/VM de cada servidor.
- As apps ligadas, por baixo do CT/VM (ou do servidor) onde correm.
- Os dispositivos ligados ao router (telemóveis, TVs…) só quando eu pedir.

## Como se liga
- Internet → router principal (ligação "wan").
- Router → extensores (ligação "mesh"; "lan" se estiverem por cabo).
- Router → servidores (ligação "lan").
- Servidor → CT/VM e CT/VM → app (ligação "runs").
- Dispositivos ao router ou ao extensor onde estão (ligação "wifi" ou "lan").

## Como se arruma
- Cada coisa fica na divisão onde está; o que não tem divisão fica fora das divisões.
- De cima para baixo: Internet, rede, servidores, máquinas, apps.
- Nomes curtos: o nome da coisa; o IP ou o número do CT/VM vai no detalhe.
- CT/VM desligados entram na mesma, com "desligado" no detalhe.
`,
};
