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
- As bases de dados de cada app de bases de dados (o ClickHouse, por exemplo), por baixo da app: uma caixa por base. Vêm do ping às bases de dados (o passo "Ping às bases de dados" da app nos workflows), que é também quem diz se cada uma está em cima ou em baixo. Quando aparece uma base nova no ping, entra no diagrama; quando sai do ping, sai do diagrama.
- Os dispositivos ligados ao router (telemóveis, TVs…) só quando eu pedir.

## Como se liga
- Internet → router principal (ligação "wan").
- Router → extensores (ligação "mesh"; "lan" se estiverem por cabo).
- Router → servidores (ligação "lan").
- Servidor → cada CT/VM (ligação "runs"): um ramo por CT/VM.
- CT/VM → cada app ligada que corre lá (ligação "runs"), com o endereço da app no detalhe.
- App de bases de dados → cada base dela (ligação "runs"); a caixa tem o nome da base e a cor vem do ping dela.
- Coolify → cada projeto/app que ele publica e que o ping conhece (as apps com "Instalada em" o Coolify, incluindo as apps personalizadas, que entram no workflow de ping pelo servidor) fica por baixo da caixa do Coolify (ligação "runs"), não do CT; segue o caminho CT → Coolify → app, cada uma com a cor do seu ping (o Coolify em baixo não pinta as apps dele).
- Dispositivos ao router ou ao extensor onde estão (ligação "wifi" ou "lan").
- O SONOFF Dongle (coordenador Zigbee) é um aparelho da casa, na divisão dele: router → dongle (ligação "lan") e Home Assistant → dongle (ligação "lan", com "Zigbee" na ligação).

## Casa e divisões
- A casa e as divisões não são caixas: a página desenha-as como molduras. A da casa fica à volta de tudo menos a Internet; as das divisões ficam dentro dela.
- Nunca cries caixas para a casa nem para as divisões, nem setas para elas.
- Cada coisa fica na divisão onde está. O que não tem divisão (o servidor, por exemplo) fica só na casa, por baixo das divisões, com os CT/VM e as apps.
- Uma divisão sem nada aparece na mesma, vazia.

## Como se arruma
- A rede numa coluna, de cima para baixo: Internet, router principal, extensores.
- Cada servidor fica à direita dessa coluna, à altura do que está por baixo do router onde liga.
- Os CT/VM de um servidor ficam todos numa só fila por baixo dele, centrada nele.
- As apps de cada CT/VM ficam empilhadas logo por baixo dele.
- As bases de dados de uma app ficam empilhadas logo por baixo dela, pela ordem do nome.
- Nomes curtos: o nome da coisa; o IP ou o número do CT/VM vai no detalhe.
- CT/VM desligados entram na mesma, com "desligado" no detalhe.
`,
};
