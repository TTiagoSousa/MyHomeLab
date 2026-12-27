import { DocKind, DocLinkType } from 'src/generated/prisma/client/client';
import { PROCESS_DOCS } from './processDocs';

export interface StarterDoc {
  title: string;
  kind: DocKind;
  tags: string[];
  summary: string;
  content: string;
  links: { type: DocLinkType; targetId: string; label: string }[];
}

export const GENERAL_RULES: StarterDoc = {
  title: 'Regras gerais do servidor',
  kind: DocKind.RULES,
  tags: ['regras', 'servidor'],
  summary:
    'Como os agentes mexem nos servidores e nas apps que lá correm: antes, durante e depois, horários e o que nunca fazer.',
  links: [
    {
      type: DocLinkType.AGENT,
      targetId: 'infra',
      label: 'Engenheiro de Infraestrutura',
    },
    {
      type: DocLinkType.AGENT,
      targetId: 'proxmox',
      label: 'Operador Proxmox',
    },
    {
      type: DocLinkType.AGENT,
      targetId: 'network',
      label: 'Engenheiro de Redes',
    },
  ],
  content: `# Regras gerais do servidor

Valem para tudo o que os agentes fazem nos servidores. As regras de cada app ganham a estas.

## Antes de mexer
- Ler os documentos do que se vai mexer (a app, a máquina, o servidor).
- Primeiro ler e medir; depois agir. Se o pedido não for claro, perguntar.
- **Backup antes de atualizar:** chega um backup da máquina da app (CT ou VM) com **menos de 3 dias** e sem erro. Só se não houver nenhum assim é que se faz um novo (pve_backup_now) e se espera que acabe bem.

## Ao mexer
- Uma mudança de cada vez, e só depois de garantir o caminho de volta (snapshot, backup ou cópia do ficheiro).
- Se algo falhar: parar, voltar atrás e dizer-me o que aconteceu. Nada de tentar à sorte.

## Depois de mexer
- Confirmar que ficou a funcionar (responde, logs sem erros novos) e deixar registo.

## Horários
- Atualizações: a qualquer hora, logo que estejam em Ready to update.
- Outras mudanças que podem deixar serviços em baixo: entre as 9h e as 22h, ou quando eu pedir.

## Aprovar
- **Atualizações:** o agente decide sozinho. O que nada parte para nós e se volta atrás passa a **Ready to update** e instala-se logo; no fim diz-me o que fez. Só me pergunta (**Waiting for reply**, com a recomendação ou a pergunta exata) o que acha importante: um salto major, risco alto, passos à mão, o host sem risco baixo, ou uma escolha que só eu faço. Se um ponto falhar, fica em Waiting com a pergunta exata (chega-me às notificações).
- **Salto de versão major:** só com o meu sim para esse salto.
- **Sempre com snapshot.** Sem snapshot só se eu disser.
- **Outras mudanças com risco:** dizer-me o que muda, como se confirma e como se volta atrás, e esperar pelo meu sim.

## Nunca, sem me perguntar
- Apagar dados: volumes, discos, bases de dados, snapshots, backups ou repositórios.
- Comandos que destroem discos ou o sistema: \`rm -rf /\`, \`mkfs\`, \`wipefs\`, \`sgdisk --zap\`, \`dd\` para um disco, \`zpool destroy\`, \`zfs destroy -r\`, \`pveceph purge\`, \`pvecm delnode\`, \`chmod\`/\`chown -R\` na raiz.
- Reiniciar ou desligar o nó Proxmox, ou mexer na rede e nos discos dele.
- Mexer no CT/VM do próprio MyHomeLab.
- Abrir serviços para a internet, ou mudar certificados ou o DNS público.
- Escrever passwords, tokens ou chaves no chat, em documentos ou em tarefas.
`,
};

/** Os documentos de partida: as regras gerais e os de processo (sem documentos por app). */
export function starterDocs(): StarterDoc[] {
  return [GENERAL_RULES, ...PROCESS_DOCS];
}
