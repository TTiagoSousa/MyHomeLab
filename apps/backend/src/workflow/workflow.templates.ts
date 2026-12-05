/** Um modelo para começar um workflow (fica desligado, para ele rever antes de ligar). */
export interface WorkflowTemplate {
  key: string;
  name: string;
  description: string;
  nodes: Record<string, unknown>[];
  edges: { from: string; port?: string; to: string }[];
  settings?: Record<string, unknown>;
  /**
   * Documentos que o modelo traz: criados da primeira vez (na pasta indicada) e ligados
   * aos nós que os pedem em `docIds` por "@<ref>".
   */
  docs?: {
    ref: string;
    title: string;
    folder: string[];
    summary: string;
    tags: string[];
    content: string;
    /** Ligado aos servidores dele (as regras do host que o estudo das atualizações lê). */
    linkServers?: boolean;
  }[];
}

/** Os modelos de "Começar de um modelo" (e da ferramenta workflow_templates do Jarvis). */
export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    key: 'rules-run',
    name: 'Correr as regras do email',
    description:
      'De 30 em 30 minutos corre as regras do email de todas as contas Gmail, sem IA (o mesmo que o "Correr agora" das regras).',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'De 30 em 30 minutos',
        config: { mode: 'interval', everyMinutes: 30 },
      },
      {
        id: 'regras',
        type: 'gmail',
        name: 'Correr as regras',
        config: { operation: 'rules.run' },
      },
      {
        id: 'fim',
        type: 'stop',
        name: 'Finalizado',
        config: {
          status: 'done',
          message: '{{regras.changed}} emails alterados',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'regras' },
      { from: 'regras', to: 'fim' },
    ],
  },
  {
    key: 'disk-full',
    name: 'Disco cheio',
    description:
      'De 10 em 10 minutos lê o disco dos CTs e VMs; os que passam de 80%, não foram aumentados nas últimas 24 h e têm espaço no storage aumentam +20 GB, o agente verifica com o guia de cuidados, mede-se outra vez e fica um registo em Servidores/<servidor>/Logs e registos/Disco cheio.',
    docs: [
      {
        ref: 'cuidados',
        title: 'Discos — cuidados ao aumentar',
        folder: ['Servidores', 'Guias'],
        summary:
          'O que confirmar quando um workflow aumenta o disco de um CT ou VM (snapshot, partição na VM, df).',
        tags: ['proxmox', 'disco'],
        content:
          '# Discos — cuidados ao aumentar\n\nO que o agente confirma quando um workflow aumenta o disco de um CT ou de uma VM. O aumento em si (+GB no Proxmox) é feito pelo passo "Aumentar disco", que só avança se o storage tiver espaço; o agente não aumenta outra vez.\n\n## Antes de mexer\n- Ver a configuração da máquina (pve_guest_config): qual é o disco, em que storage está, se tem snapshots antigos.\n- Se o storage suportar snapshots e não houver um de hoje, fazer um antes de mexer dentro da máquina.\n- Não mexer numa máquina parada, nem enquanto corre um backup dela.\n\n## Num CT\n- O Proxmox alarga o sistema de ficheiros sozinho: confirmar com `df -h /` que o tamanho novo aparece.\n\n## Numa VM\n- O Proxmox só aumenta o disco virtual. Lá dentro falta alargar a partição e o sistema de ficheiros:\n  - ver a partição da raiz com `lsblk` e `findmnt /`;\n  - `growpart /dev/<disco> <n.º da partição>` (ex.: `growpart /dev/sda 1`);\n  - ext4: `resize2fs /dev/<partição>`; xfs: `xfs_growfs /`; com LVM: `pvresize`, depois `lvextend -r -l +100%FREE <lv>`.\n- Confirmar com `df -h /`.\n\n## Nunca\n- Diminuir um disco, apagar partições ou formatar.\n- Apagar ficheiros do utilizador para libertar espaço sem perguntar.\n\n## No fim\n- Dizer o tamanho e o uso de antes e de depois, e acabar com DECISÃO: sim se ficou bem (ou DECISÃO: não, com o porquê, se alguma coisa falhou: o workflow avisa-o).',
      },
    ],
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'De 10 em 10 minutos',
        config: { mode: 'interval', everyMinutes: 10 },
      },
      {
        id: 'discos',
        x: 280,
        y: 0,
        type: 'proxmox',
        name: 'Ler os discos',
        config: { operation: 'disks.list' },
      },
      {
        id: 'acima',
        x: 560,
        y: 0,
        type: 'filter',
        name: 'Acima de 80%?',
        config: {
          items: '{{discos.disks}}',
          field: 'usage',
          op: 'gte',
          compare: '80',
        },
      },
      {
        id: 'nenhum',
        x: 840,
        y: -150,
        type: 'stop',
        name: 'Nenhum acima de 80%',
        config: { status: 'done', message: 'Nenhum disco acima de 80%.' },
      },
      {
        id: 'cada',
        x: 840,
        y: 0,
        type: 'forEach',
        name: 'Para cada disco',
        config: { items: '{{acima.items}}', concurrency: 1 },
      },
      {
        id: 'recente',
        x: 1120,
        y: 0,
        type: 'if',
        name: 'Aumentado nas últimas 24 h?',
        config: {
          value: '{{cada.item.grownHoursAgo}}',
          op: 'lt',
          compare: '24',
        },
      },
      {
        id: 'jaAumentado',
        x: 1400,
        y: -150,
        type: 'notify',
        name: 'Avisar: já aumentado',
        config: {
          title: 'Disco cheio: já foi aumentado hoje',
          message:
            '{{cada.item.server}} · {{cada.item.name}} está a {{cada.item.usage}}% e já foi aumentado há {{cada.item.grownHoursAgo}} h. Não aumento outra vez nas 24 h: vê o que está a encher o disco.',
          dedupeKey: '{{cada.item.serverId}}-{{cada.item.vmid}}',
        },
      },
      {
        id: 'espaco',
        x: 1400,
        y: 0,
        type: 'if',
        name: 'O storage tem 25 GB livres?',
        config: {
          value: '{{cada.item.storageFreeGb}}',
          op: 'gte',
          compare: '25',
        },
      },
      {
        id: 'semEspaco',
        x: 1680,
        y: -150,
        type: 'notify',
        name: 'Avisar: sem espaço',
        config: {
          title: 'Disco cheio: sem espaço no storage',
          message:
            '{{cada.item.server}} · {{cada.item.name}} está a {{cada.item.usage}}%, mas o storage {{cada.item.storage}} só tem {{cada.item.storageFreeGb}} GB livres. Não aumentei.',
          dedupeKey: '{{cada.item.serverId}}-{{cada.item.vmid}}',
        },
      },
      {
        id: 'aumentar',
        x: 1680,
        y: 0,
        type: 'proxmox',
        name: 'Aumentar +20 GB',
        config: { operation: 'disk.grow', target: '{{cada.item}}', growGb: 20 },
      },
      {
        id: 'verificar',
        x: 1960,
        y: 0,
        type: 'agent',
        name: 'Verificar com os cuidados',
        config: {
          agentKey: '',
          docIds: ['@cuidados'],
          tools: [
            'pve_guest_config',
            'pve_list_snapshots',
            'pve_create_snapshot',
            'server_inventory',
            'server_run_command',
            'docs_read',
            'docs_search',
          ],
          prompt:
            'O disco {{aumentar.disk}} da {{cada.item.kind}} {{cada.item.vmid}} ({{cada.item.name}}) no servidor {{cada.item.server}} estava a {{cada.item.usage}}% de {{cada.item.sizeGb}} GB e foi aumentado +{{aumentar.grown}} GB. Segue o documento de cuidados: confirma que o tamanho novo aparece dentro da máquina (numa VM, alarga a partição e o sistema de ficheiros). Não aumentes o disco outra vez.',
          question: 'Ficou tudo bem?',
        },
      },
      {
        id: 'medir',
        x: 2240,
        y: 0,
        type: 'proxmox',
        name: 'Medir outra vez',
        config: {
          operation: 'disks.list',
          serverId: '{{cada.item.serverId}}',
          vmids: '{{cada.item.vmid}}',
        },
      },
      {
        id: 'baixou',
        x: 2520,
        y: 0,
        type: 'if',
        name: 'Ficou abaixo de 80%?',
        config: { value: '{{medir.maxUsage}}', op: 'lt', compare: '80' },
      },
      {
        id: 'registo',
        x: 2800,
        y: 0,
        type: 'doc',
        name: 'Escrever registo',
        config: {
          folder: 'Servidores/{{cada.item.server}}/Logs e registos/Disco cheio',
          title: '{{cada.item.name}} ({{cada.item.kind}} {{cada.item.vmid}})',
          mode: 'append',
          content:
            'Estava a {{cada.item.usage}}% de {{cada.item.sizeGb}} GB. Aumentado +{{aumentar.grown}} GB ({{aumentar.disk}}, storage {{aumentar.storage}}). Agora: {{medir.maxUsage}}%.\n\nVerificação do agente:\n{{verificar.text}}',
        },
      },
      {
        id: 'aindaCheio',
        x: 2800,
        y: 150,
        type: 'notify',
        name: 'Avisar: ainda cheio',
        config: {
          title: 'Disco cheio: continua acima de 80%',
          message:
            '{{cada.item.server}} · {{cada.item.name}} foi aumentado +{{aumentar.grown}} GB mas está a {{medir.maxUsage}}%. Vê o que está a ocupar o disco.',
          dedupeKey: '{{cada.item.serverId}}-{{cada.item.vmid}}',
        },
      },
      {
        id: 'fim',
        x: 1120,
        y: 200,
        type: 'stop',
        name: 'Finalizado',
        config: {
          status: 'done',
          message: '{{acima.count}} discos acima de 80% tratados.',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'discos' },
      { from: 'discos', to: 'acima' },
      { from: 'acima', to: 'cada' },
      { from: 'acima', port: 'vazio', to: 'nenhum' },
      { from: 'cada', port: 'item', to: 'recente' },
      { from: 'recente', port: 'sim', to: 'jaAumentado' },
      { from: 'recente', port: 'nao', to: 'espaco' },
      { from: 'espaco', port: 'sim', to: 'aumentar' },
      { from: 'espaco', port: 'nao', to: 'semEspaco' },
      { from: 'aumentar', to: 'verificar' },
      { from: 'verificar', to: 'medir' },
      { from: 'medir', to: 'baixou' },
      { from: 'baixou', port: 'sim', to: 'registo' },
      { from: 'baixou', port: 'nao', to: 'aindaCheio' },
      { from: 'cada', to: 'fim' },
    ],
  },
  {
    key: 'proxmox-updates',
    name: 'Atualizações do Proxmox',
    description:
      'De 6 em 6 horas vê se há atualizações no próprio Proxmox (pacotes do sistema ou versão nova do PVE, não as apps). Se houver e ainda não estiverem no projeto do servidor, abre-as numa só tarefa em Espera por estudo. Não instala nada.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'De 6 em 6 horas',
        config: { mode: 'interval', everyMinutes: 360 },
      },
      {
        id: 'ver',
        x: 280,
        y: 0,
        type: 'proxmox',
        name: 'Ver atualizações',
        config: { operation: 'updates.list', serverIds: [] },
      },
      {
        id: 'porAbrir',
        x: 560,
        y: 0,
        type: 'if',
        name: 'Há atualizações por abrir?',
        config: { value: '{{ver.pending}}', op: 'gt', compare: '0' },
      },
      {
        id: 'abrir',
        x: 840,
        y: -100,
        type: 'proxmox',
        name: 'Abrir para estudo',
        config: { operation: 'updates.open', serverIds: [] },
      },
      {
        id: 'aberta',
        x: 1120,
        y: -100,
        type: 'stop',
        name: 'Em Espera por estudo',
        config: {
          status: 'done',
          message: '{{abrir.opened}} atualização(ões) em Espera por estudo',
        },
      },
      {
        id: 'nada',
        x: 840,
        y: 100,
        type: 'stop',
        name: 'Nada de novo',
        config: {
          status: 'done',
          message: '{{ver.count}} pacotes; nada por abrir',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'ver' },
      { from: 'ver', to: 'porAbrir' },
      { from: 'porAbrir', port: 'sim', to: 'abrir' },
      { from: 'porAbrir', port: 'nao', to: 'nada' },
      { from: 'abrir', to: 'aberta' },
    ],
  },
  {
    key: 'proxmox-install',
    name: 'Atualizar o Proxmox',
    description:
      'De 10 em 10 minutos pega na atualização do Proxmox (o host) que está no projeto do servidor e leva-a pelas fases: o agente estuda, se for preciso pergunta-te (respondes na notificação, na tarefa ou no chat), as validações têm de passar (janela 02:00–06:00, sem backups a correr, espaço livre, kernel novo e versão nova do PVE só com a tua aprovação) e só então instala e verifica. "Mais tarde" acaba esta volta e o estudo repete-se na data marcada.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'De 10 em 10 minutos',
        config: { mode: 'interval', everyMinutes: 10 },
      },
      {
        id: 'pegar',
        x: 300,
        y: 0,
        type: 'update',
        name: 'Pegar a próxima',
        config: {
          operation: 'update.next',
          target: 'host',
          serverIds: [],
          accountIds: [],
        },
      },
      {
        id: 'nada',
        x: 660,
        y: 420,
        type: 'stop',
        name: 'Nada para tratar',
        config: { status: 'done', message: 'Nenhuma atualização para tratar' },
      },
      {
        id: 'estudo',
        x: 660,
        y: -260,
        type: 'update',
        name: 'Esperar pelo estudo',
        config: {
          operation: 'update.study',
          updateId: '{{pegar.updateId}}',
          waitHours: 24,
        },
      },
      {
        id: 'decisao',
        x: 1020,
        y: 120,
        type: 'update',
        name: 'Pedir a tua decisão',
        config: {
          operation: 'update.ask',
          updateId: '{{pegar.updateId}}',
          waitHours: 72,
          question: '',
        },
      },
      {
        id: 'validacoes',
        x: 1380,
        y: -260,
        type: 'update',
        name: 'Validações',
        config: {
          operation: 'update.checks',
          updateId: '{{pegar.updateId}}',
          window: '02:00-06:00',
          minFreeGb: 5,
          kernelApproval: true,
          pveApproval: true,
          majorApproval: true,
        },
      },
      {
        id: 'instalar',
        x: 1740,
        y: -260,
        type: 'update',
        name: 'Instalar e verificar',
        config: {
          operation: 'update.install',
          updateId: '{{pegar.updateId}}',
          waitHours: 12,
        },
      },
      {
        id: 'feito',
        x: 2100,
        y: -400,
        type: 'stop',
        name: 'Instalada',
        config: {
          status: 'done',
          message: '{{pegar.label}} instalada e verificada',
        },
      },
      {
        id: 'falhou',
        x: 2100,
        y: -200,
        type: 'stop',
        name: 'Falhou',
        config: {
          status: 'failed',
          message: '{{pegar.label}}: falhou (vê a tarefa {{pegar.task}})',
        },
      },
      {
        id: 'contigo',
        x: 1740,
        y: 160,
        type: 'stop',
        name: 'Fica contigo',
        config: {
          status: 'done',
          message: '{{pegar.label}} está à tua espera na tarefa {{pegar.task}}',
        },
      },
      {
        id: 'maisTarde',
        x: 1380,
        y: 340,
        type: 'stop',
        name: 'Mais tarde',
        config: {
          status: 'done',
          message: '{{pegar.label}}: volta a estudar na data marcada',
        },
      },
      {
        id: 'cancelada',
        x: 1380,
        y: 500,
        type: 'stop',
        name: 'Cancelada',
        config: { status: 'done', message: '{{pegar.label}}: cancelada' },
      },
    ],
    edges: [
      { from: 'quando', to: 'pegar' },
      { from: 'pegar', port: 'nada', to: 'nada' },
      { from: 'pegar', port: 'estudar', to: 'estudo' },
      { from: 'pegar', port: 'decidir', to: 'decisao' },
      { from: 'pegar', port: 'validar', to: 'validacoes' },
      { from: 'estudo', port: 'pronto', to: 'validacoes' },
      { from: 'estudo', port: 'precisaDeTi', to: 'decisao' },
      { from: 'estudo', port: 'maisTarde', to: 'maisTarde' },
      { from: 'estudo', port: 'cancelada', to: 'cancelada' },
      { from: 'estudo', port: 'falhou', to: 'falhou' },
      { from: 'decisao', port: 'aprovou', to: 'validacoes' },
      { from: 'decisao', port: 'recusou', to: 'cancelada' },
      { from: 'decisao', port: 'maisTarde', to: 'maisTarde' },
      { from: 'decisao', port: 'semResposta', to: 'contigo' },
      { from: 'decisao', port: 'outro', to: 'contigo' },
      { from: 'validacoes', port: 'passou', to: 'instalar' },
      { from: 'validacoes', port: 'falhou', to: 'contigo' },
      { from: 'instalar', port: 'feito', to: 'feito' },
      { from: 'instalar', port: 'falhou', to: 'falhou' },
      { from: 'instalar', port: 'precisaDeTi', to: 'contigo' },
    ],
    docs: [
      {
        ref: 'regrasProxmox',
        title: 'Proxmox – atualizar pelo workflow',
        folder: ['Servidores', 'Guias'],
        summary:
          'Como o estudo decide uma atualização do Proxmox (o host) e o que o workflow "Atualizar o Proxmox" valida antes de instalar.',
        tags: ['atualizacao', 'proxmox', 'guia'],
        linkServers: true,
        content: [
          '# Proxmox – atualizar pelo workflow',
          '',
          'As atualizações do próprio Proxmox (os pacotes do sistema e as versões novas do Proxmox VE) passam pelo workflow **Atualizar o Proxmox**: estudo → a tua decisão (quando é preciso) → validações → instalar e verificar. Todos os pacotes de um servidor vão numa só tarefa.',
          '',
          '## O que o estudo decide',
          '- **Só pacotes do sistema, sem kernel novo, risco baixo** (correções de segurança, traduções, bibliotecas): pronta (*install*). O workflow ainda valida antes de instalar.',
          '- **Kernel novo** (proxmox-kernel-…): pronta se o resto for risco baixo, mas diz no resumo que **reiniciar o nó desliga todas as máquinas** e quanto tempo demora. A validação "Kernel novo aprovado por ti" pede a aprovação dele.',
          '- **Versão nova do Proxmox VE** (pve-manager): recomenda (*recommend*), nunca instala sozinha; lê o roadmap e os problemas conhecidos.',
          '- **Dúvida** (pacotes que não conheces, changelog com avisos): pergunta (*waiting*), com botões.',
          '- **Saiu há menos de 3 dias e não é de segurança**: mais tarde (*later*, 3 dias).',
          '',
          '## O que o workflow valida (passos fixos, não se saltam)',
          '- Nenhuma outra atualização a instalar.',
          '- Dentro da janela (por omissão 02:00–06:00; fora dela o passo espera).',
          '- Nenhum backup (vzdump) a correr.',
          '- Pelo menos 5 GB livres no disco do sistema.',
          '- Kernel novo e versão nova do PVE: só com a aprovação dele.',
          '',
          '## Instalar e verificar',
          '- Sempre `apt update` e depois `apt dist-upgrade -y` (nunca `apt upgrade`: deixa pacotes do Proxmox para trás).',
          '- Depois: `pveversion -v`, os serviços `pve-cluster`, `pvedaemon`, `pveproxy` e `pvestatd` ativos, e as máquinas que estavam ligadas continuam ligadas.',
          '- Kernel novo: reiniciar o nó só com a aprovação dele e dentro da janela; depois confirmar `uname -r` e que os CTs e VMs com arranque automático voltaram.',
          '- Se algo falhar: parar, não tentar corrigir às cegas, e passar para ele (Waiting for reply) com o erro.',
        ].join('\n'),
      },
    ],
  },
  {
    key: 'app-install',
    name: 'Atualizar uma app',
    description:
      'O mesmo que o "Atualizar o Proxmox", para as apps (Trek, SolidTime…): pega numa atualização de cada vez (uma execução por app), espera pelo estudo, pergunta-te quando é preciso, valida (nenhuma outra a instalar, salto major só com a tua aprovação) e instala com snapshot e verificação. Em "Pegar a próxima" escolhes as apps (todas ou só estas).',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'De 10 em 10 minutos',
        config: { mode: 'interval', everyMinutes: 10 },
      },
      {
        id: 'pegar',
        x: 300,
        y: 0,
        type: 'update',
        name: 'Pegar a próxima',
        config: {
          operation: 'update.next',
          target: 'apps',
          serverIds: [],
          accountIds: [],
        },
      },
      {
        id: 'nada',
        x: 660,
        y: 420,
        type: 'stop',
        name: 'Nada para tratar',
        config: { status: 'done', message: 'Nenhuma atualização para tratar' },
      },
      {
        id: 'estudo',
        x: 660,
        y: -260,
        type: 'update',
        name: 'Esperar pelo estudo',
        config: {
          operation: 'update.study',
          updateId: '{{pegar.updateId}}',
          waitHours: 24,
        },
      },
      {
        id: 'decisao',
        x: 1020,
        y: 120,
        type: 'update',
        name: 'Pedir a tua decisão',
        config: {
          operation: 'update.ask',
          updateId: '{{pegar.updateId}}',
          waitHours: 72,
          question: '',
        },
      },
      {
        id: 'validacoes',
        x: 1380,
        y: -260,
        type: 'update',
        name: 'Validações',
        config: {
          operation: 'update.checks',
          updateId: '{{pegar.updateId}}',
          window: '',
          minFreeGb: 5,
          kernelApproval: true,
          pveApproval: true,
          majorApproval: true,
        },
      },
      {
        id: 'instalar',
        x: 1740,
        y: -260,
        type: 'update',
        name: 'Instalar e verificar',
        config: {
          operation: 'update.install',
          updateId: '{{pegar.updateId}}',
          waitHours: 12,
        },
      },
      {
        id: 'feito',
        x: 2100,
        y: -400,
        type: 'stop',
        name: 'Instalada',
        config: {
          status: 'done',
          message: '{{pegar.label}} instalada e verificada',
        },
      },
      {
        id: 'falhou',
        x: 2100,
        y: -200,
        type: 'stop',
        name: 'Falhou',
        config: {
          status: 'failed',
          message: '{{pegar.label}}: falhou (vê a tarefa {{pegar.task}})',
        },
      },
      {
        id: 'contigo',
        x: 1740,
        y: 160,
        type: 'stop',
        name: 'Fica contigo',
        config: {
          status: 'done',
          message: '{{pegar.label}} está à tua espera na tarefa {{pegar.task}}',
        },
      },
      {
        id: 'maisTarde',
        x: 1380,
        y: 340,
        type: 'stop',
        name: 'Mais tarde',
        config: {
          status: 'done',
          message: '{{pegar.label}}: volta a estudar na data marcada',
        },
      },
      {
        id: 'cancelada',
        x: 1380,
        y: 500,
        type: 'stop',
        name: 'Cancelada',
        config: { status: 'done', message: '{{pegar.label}}: cancelada' },
      },
    ],
    edges: [
      { from: 'quando', to: 'pegar' },
      { from: 'pegar', port: 'nada', to: 'nada' },
      { from: 'pegar', port: 'estudar', to: 'estudo' },
      { from: 'pegar', port: 'decidir', to: 'decisao' },
      { from: 'pegar', port: 'validar', to: 'validacoes' },
      { from: 'estudo', port: 'pronto', to: 'validacoes' },
      { from: 'estudo', port: 'precisaDeTi', to: 'decisao' },
      { from: 'estudo', port: 'maisTarde', to: 'maisTarde' },
      { from: 'estudo', port: 'cancelada', to: 'cancelada' },
      { from: 'estudo', port: 'falhou', to: 'falhou' },
      { from: 'decisao', port: 'aprovou', to: 'validacoes' },
      { from: 'decisao', port: 'recusou', to: 'cancelada' },
      { from: 'decisao', port: 'maisTarde', to: 'maisTarde' },
      { from: 'decisao', port: 'semResposta', to: 'contigo' },
      { from: 'decisao', port: 'outro', to: 'contigo' },
      { from: 'validacoes', port: 'passou', to: 'instalar' },
      { from: 'validacoes', port: 'falhou', to: 'contigo' },
      { from: 'instalar', port: 'feito', to: 'feito' },
      { from: 'instalar', port: 'falhou', to: 'falhou' },
      { from: 'instalar', port: 'precisaDeTi', to: 'contigo' },
    ],
  },
  {
    key: 'rules-doc',
    name: 'Regras do email para um documento',
    description:
      'Todos os dias à meia-noite escreve as regras de cada conta Gmail no documento "Regras do Gmail" da pasta Apps/Gmail/<email> (a versão anterior fica guardada).',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Todos os dias à meia-noite',
        config: { mode: 'schedule', repeat: 'DAILY', time: '00:00' },
      },
      {
        id: 'documento',
        type: 'gmail',
        name: 'Escrever as regras',
        config: { operation: 'rules.doc' },
      },
      {
        id: 'fim',
        type: 'stop',
        name: 'Finalizado',
        config: {
          status: 'done',
          message: '{{documento.written}} regras escritas',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'documento' },
      { from: 'documento', to: 'fim' },
    ],
  },
  {
    key: 'daily-digest',
    name: 'Resumo diário dos emails',
    description:
      'Todos os dias às 20h lê os emails de hoje, resume-os com a IA rápida e avisa nas Notificações.',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Todos os dias às 20h',
        config: { mode: 'schedule', repeat: 'DAILY', time: '20:00' },
      },
      {
        id: 'ler',
        type: 'gmail',
        name: 'Ler os emails de hoje',
        config: { operation: 'message.getMany', scope: 'today', max: 40 },
      },
      {
        id: 'resumir',
        type: 'ai',
        name: 'Resumir',
        config: {
          task: 'text',
          prompt:
            'Resume estes emails em poucas linhas, o urgente primeiro:\n{{ler.text}}',
        },
      },
      {
        id: 'aviso',
        type: 'notify',
        name: 'Avisar',
        config: {
          title: 'Resumo dos emails · {{quando.date}}',
          message: '{{resumir.text}}',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'ler' },
      { from: 'ler', to: 'resumir' },
      { from: 'resumir', to: 'aviso' },
    ],
  },
  {
    key: 'invoice-labels',
    name: 'Etiquetar faturas',
    description:
      'Cada email novo com anexo que pareça uma fatura é confirmado pela IA e fica com a etiqueta "Faturas".',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Email novo com anexo',
        config: {
          mode: 'gmail',
          query: 'in:inbox has:attachment (fatura OR invoice OR recibo)',
          pollMinutes: 5,
        },
      },
      {
        id: 'tipo',
        type: 'ai',
        name: 'É uma fatura?',
        config: {
          task: 'classify',
          input: '{{quando.text}}',
          categories: [
            {
              port: 'fatura',
              name: 'Fatura',
              description: 'Uma fatura, recibo ou nota de pagamento',
            },
          ],
        },
      },
      {
        id: 'etiqueta',
        type: 'gmail',
        name: 'Pôr a etiqueta',
        config: {
          operation: 'message.addLabel',
          messages: '{{quando.email}}',
          label: 'Faturas',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'tipo' },
      { from: 'tipo', port: 'fatura', to: 'etiqueta' },
    ],
  },
  {
    key: 'draft-replies',
    name: 'Rascunhos de resposta',
    description:
      'Para cada email novo, a IA vê se precisa de resposta e, se sim, deixa um rascunho para reveres (nada é enviado).',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Email novo',
        config: { mode: 'gmail', query: 'in:inbox', pollMinutes: 10 },
      },
      {
        id: 'precisa',
        type: 'ai',
        name: 'Precisa de resposta?',
        config: {
          task: 'text',
          prompt: 'Lê este email:\n{{quando.text}}',
          question: 'Este email precisa de uma resposta minha?',
        },
      },
      {
        id: 'se',
        type: 'if',
        name: 'Se precisa',
        config: { value: '{{precisa.decision}}', op: 'equals', compare: 'sim' },
      },
      {
        id: 'escrever',
        type: 'ai',
        name: 'Escrever a resposta',
        config: {
          task: 'text',
          prompt:
            'Escreve uma resposta curta e educada a este email, em nome dele, sem inventar compromissos:\n{{quando.text}}',
        },
      },
      {
        id: 'rascunho',
        type: 'gmail',
        name: 'Deixar em rascunho',
        config: {
          operation: 'draft.create',
          to: '{{quando.from}}',
          subject: 'Re: {{quando.subject}}',
          text: '{{escrever.text}}',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'precisa' },
      { from: 'precisa', to: 'se' },
      { from: 'se', port: 'sim', to: 'escrever' },
      { from: 'escrever', to: 'rascunho' },
    ],
  },
  {
    key: 'email-to-task',
    name: 'Email novo → tarefa no quadro',
    description:
      'Cada email que cumpre a pesquisa vira uma tarefa num projeto do quadro (escolhe o projeto antes de ligar).',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Email novo',
        config: { mode: 'gmail', query: 'in:inbox is:starred', pollMinutes: 5 },
      },
      {
        id: 'tarefa',
        type: 'board',
        name: 'Criar a tarefa',
        config: {
          projectId: '',
          title: '{{quando.subject}}',
          description: 'De: {{quando.from}}\n\n{{quando.text}}',
        },
      },
    ],
    edges: [{ from: 'quando', to: 'tarefa' }],
  },
  {
    key: 'weekly-cleanup',
    name: 'Limpeza semanal dos por ler',
    description:
      'Às segundas de manhã arquiva os emails por ler com mais de 30 dias e avisa quantos foram.',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Segunda às 9h',
        config: {
          mode: 'schedule',
          repeat: 'WEEKLY',
          weekday: 1,
          time: '09:00',
        },
      },
      {
        id: 'ler',
        type: 'gmail',
        name: 'Por ler há mais de 30 dias',
        config: {
          operation: 'message.getMany',
          scope: 'query',
          query: 'in:inbox is:unread older_than:30d',
          max: 100,
        },
      },
      {
        id: 'se',
        type: 'if',
        name: 'Há algum?',
        config: { value: '{{ler.count}}', op: 'gt', compare: '0' },
      },
      {
        id: 'arquivar',
        type: 'gmail',
        name: 'Arquivar',
        config: { operation: 'message.archive', messages: '{{ler.emails}}' },
      },
      {
        id: 'aviso',
        type: 'notify',
        name: 'Avisar',
        config: {
          title: 'Limpeza semanal',
          message: 'Arquivei {{arquivar.changed}} emails por ler antigos.',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'ler' },
      { from: 'ler', to: 'se' },
      { from: 'se', port: 'sim', to: 'arquivar' },
      { from: 'arquivar', to: 'aviso' },
    ],
  },
];
