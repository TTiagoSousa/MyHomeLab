import { UPDATE_STATES } from 'src/board/helpers/defaultStates';

/** Um modelo para começar um workflow (fica desligado, para ele rever antes de ligar). */
export interface WorkflowTemplate {
  key: string;
  name: string;
  description: string;
  nodes: Record<string, unknown>[];
  edges: { from: string; port?: string; to: string }[];
  settings?: Record<string, unknown>;
  /** É do servidor: sem projeto escolhido, fica no projeto do servidor (o das atualizações). */
  serverProject?: boolean;
  /**
   * As colunas por onde a tarefa passa sozinha (pelo estado), além das dos passos: se o
   * projeto das atualizações não as tiver, criam-se na divisão delas ao criar o workflow.
   */
  columns?: string[];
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
/** O que o agente usa para rever a lista das atualizações antes de pegar numa. */
const REVIEW_TOOLS = [
  'updates_list',
  'update_list_new',
  'update_status',
  'update_set_status',
  'update_queue_first',
];

const STUDY_REVIEW_PROMPT = [
  'Antes do estudo, vê a lista inteira: updates_list (as abertas) e, se precisares, update_status de cada uma.',
  'Olha para as que estão em «Espera por estudo» e decide:',
  '- cancelar (update_set_status cancelled, com a razão) as que não vale a pena estudar: há outra aberta da mesma app ou peça com uma versão mais nova (fica a mais nova), está repetida, a app já está nessa versão ou à frente, ou não se instala por aqui (ex.: o Home Assistant só informa a versão);',
  '- pôr no topo (update_queue_first, com a razão) a que deve ser estudada primeiro: uma correção de segurança, a app mais importante ou a que espera há mais tempo. Se a ordem já está bem, não mexas.',
  'Não estudes, não instales e não mexas nas que estão noutras colunas.',
  'Responde numa linha: o que cancelaste, o que puseste no topo e porquê (ou «a lista está bem»).',
].join('\n');

/** A tarefa do quadro de uma issue nova do GitHub (sem repetir a que já lá está aberta). */
const GITHUB_TASK = {
  projectId: '',
  skipIfExists: true,
  title: '#{{quando.number}} {{quando.title}}',
  description:
    '{{quando.url}}\n\nEtiquetas: {{quando.labels}}\nAberta por: {{quando.author}}\n\n{{quando.body}}',
};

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
    serverProject: true,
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
    key: 'proxmox-install',
    serverProject: true,
    name: 'Atualizar o Proxmox',
    description:
      'De 6 em 6 horas vê se há atualizações no próprio Proxmox (pacotes do sistema ou versão nova do PVE, não as apps) e abre as novas numa só tarefa em Espera por estudo. Depois pega na atualização do host que está no projeto do servidor e leva-a pelas fases: o agente estuda, se for preciso pergunta-te (respondes na notificação, na tarefa ou no chat), as validações têm de passar (janela 02:00–06:00, sem backups a correr, espaço livre, kernel novo e versão nova do PVE só com a tua aprovação) e só então instala e verifica. "Mais tarde" acaba esta volta e o estudo repete-se na data marcada.',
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
        config: {
          operation: 'updates.list',
          serverIds: [],
          onFail: 'continue',
        },
      },
      {
        id: 'porAbrir',
        x: 560,
        y: 0,
        type: 'if',
        name: 'Há atualizações novas?',
        config: { value: '{{ver.pending}}', op: 'gt', compare: '0' },
      },
      {
        id: 'abrir',
        x: 840,
        y: -160,
        type: 'proxmox',
        name: 'Abrir para estudo',
        config: { operation: 'updates.open', serverIds: [] },
      },
      {
        id: 'pegar',
        x: 1140,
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
        x: 1500,
        y: 420,
        type: 'stop',
        name: 'Nada para tratar',
        config: { status: 'done', message: 'Nenhuma atualização para tratar' },
      },
      {
        id: 'estudo',
        x: 1500,
        y: -260,
        type: 'update',
        name: 'Estudar',
        config: {
          operation: 'update.study',
          updateId: '{{pegar.updateId}}',
          waitHours: 24,
        },
      },
      {
        id: 'decisao',
        x: 1860,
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
        x: 2220,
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
        x: 2580,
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
        x: 2940,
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
        x: 2940,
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
        x: 2580,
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
        x: 2220,
        y: 340,
        type: 'stop',
        name: 'Mais tarde',
        config: {
          status: 'done',
          message: '{{pegar.label}}: volta a estudar na data marcada',
        },
      },
      {
        id: 'estudado',
        x: 1860,
        y: -520,
        type: 'stop',
        name: 'Estudo feito',
        config: {
          status: 'done',
          message: '{{pegar.label}}: estudo feito, fica em Estudo feito',
        },
      },
      {
        id: 'cancelada',
        x: 2220,
        y: 500,
        type: 'stop',
        name: 'Cancelada',
        config: { status: 'done', message: '{{pegar.label}}: cancelada' },
      },
    ],
    edges: [
      { from: 'quando', to: 'ver' },
      { from: 'ver', to: 'porAbrir' },
      { from: 'porAbrir', port: 'sim', to: 'abrir' },
      { from: 'porAbrir', port: 'nao', to: 'pegar' },
      { from: 'abrir', to: 'pegar' },
      { from: 'pegar', port: 'nada', to: 'nada' },
      { from: 'pegar', port: 'estudar', to: 'estudo' },
      { from: 'pegar', port: 'decidir', to: 'decisao' },
      { from: 'pegar', port: 'validar', to: 'validacoes' },
      { from: 'estudo', port: 'feito', to: 'estudado' },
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
          'As atualizações do próprio Proxmox (os pacotes do sistema e as versões novas do Proxmox VE) passam pelo workflow **Atualizar o Proxmox**: de 6 em 6 horas vê se há novas e abre-as → estudo → a tua decisão (quando é preciso) → validações → instalar e verificar. Cada servidor tem duas atualizações à parte, cada uma com a sua tarefa: a **versão nova do Proxmox VE** (pve-manager e proxmox-ve) e os **pacotes do sistema** (o kernel e o resto do Debian, sem o Proxmox VE).',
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
          '- **Versão nova do Proxmox VE:** `apt update` e depois `apt dist-upgrade -y` (nunca `apt upgrade`: deixa pacotes do Proxmox para trás). Os pacotes do sistema vão juntos e a atualização deles fecha-se sozinha.',
          '- **Pacotes do sistema:** `apt update` e depois `apt-get install -y --only-upgrade` com os pacotes da lista (update_release_notes), nunca o `pve-manager` nem o `proxmox-ve`. Se o apt os quiser puxar, parar e passar para ele.',
          '- Depois: `pveversion -v`, os serviços `pve-cluster`, `pvedaemon`, `pveproxy` e `pvestatd` ativos, e as máquinas que estavam ligadas continuam ligadas.',
          '- Kernel novo: reiniciar o nó só com a aprovação dele e dentro da janela; depois confirmar `uname -r` e que os CTs e VMs com arranque automático voltaram.',
          '- Se algo falhar: parar, não tentar corrigir às cegas, e passar para ele (Waiting for reply) com o erro.',
        ].join('\n'),
      },
    ],
  },
  {
    key: 'app-install',
    serverProject: true,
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
        name: 'Estudar',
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
        id: 'estudado',
        x: 1860,
        y: -520,
        type: 'stop',
        name: 'Estudo feito',
        config: {
          status: 'done',
          message: '{{pegar.label}}: estudo feito, fica em Estudo feito',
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
      { from: 'estudo', port: 'feito', to: 'estudado' },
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
    key: 'github-issue-to-task',
    name: 'Issue nova → tarefa no quadro',
    description:
      'Cada issue nova (aberta) num repositório do GitHub vira uma tarefa num projeto do quadro, com a ligação, as etiquetas e o texto. Escolhe o repositório e o projeto antes de ligar.',
    nodes: [
      {
        id: 'quando',
        type: 'trigger',
        name: 'Issue nova no GitHub',
        config: { mode: 'github', repo: '', labels: '', pollMinutes: 5 },
      },
      {
        id: 'tarefa',
        type: 'board',
        name: 'Criar a tarefa',
        config: GITHUB_TASK,
      },
    ],
    edges: [{ from: 'quando', to: 'tarefa' }],
  },
  {
    key: 'github-issue-study',
    name: 'Issue nova → tarefa e estudo do agente',
    description:
      'Cada issue nova num repositório do GitHub vira uma tarefa no quadro; depois um agente (escolhe um com as ferramentas do GitHub, como o Engenheiro de Infraestrutura) estuda-a, só a ler, e o estudo fica como comentário na issue. Escolhe o repositório, o projeto e o agente antes de ligar.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'Issue nova no GitHub',
        config: { mode: 'github', repo: '', labels: '', pollMinutes: 5 },
      },
      {
        id: 'tarefa',
        x: 280,
        y: 0,
        type: 'board',
        name: 'Criar a tarefa',
        config: GITHUB_TASK,
      },
      {
        id: 'estudo',
        x: 560,
        y: 0,
        type: 'agent',
        name: 'Agente: estudar a issue',
        config: {
          agentKey: '',
          tools: [
            'github_issue',
            'github_issues',
            'github_pulls',
            'github_runs',
            'docs_read',
            'docs_search',
          ],
          prompt: [
            'Estuda a issue #{{quando.number}} «{{quando.title}}» do repositório {{quando.repo}} ({{quando.url}}). Só lês: não mudes nada no GitHub nem no quadro.',
            'Lê-a com github_issue (a descrição e os comentários) e vê se há issues parecidas (github_issues), pull requests ligados (github_pulls) ou falhas recentes no CI (github_runs).',
            'Responde em markdown curto, que vai como comentário na issue: o que é pedido, a causa provável ou por onde começar, os passos para resolver e o que falta saber.',
          ].join('\n'),
        },
      },
      {
        id: 'comentar',
        x: 840,
        y: 0,
        type: 'github',
        name: 'Comentar o estudo na issue',
        config: {
          operation: 'issue.comment',
          accountId: '',
          repo: '{{quando.repo}}',
          number: '{{quando.number}}',
          body: '**Estudo do agente (MyHomeLab)** · tarefa #{{tarefa.number}} no quadro\n\n{{estudo.text}}',
        },
      },
    ],
    edges: [
      { from: 'quando', to: 'tarefa' },
      { from: 'tarefa', to: 'estudo' },
      { from: 'estudo', to: 'comentar' },
    ],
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
  {
    key: 'adguard-blocklists',
    name: 'Atualizar as listas de bloqueio',
    description:
      'Todos os dias às 4h descarrega já as listas de bloqueio do AdGuard (as ligadas) e diz quantas mudaram. Se uma falhar, o passo falha e fica no registo.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'Todos os dias às 4h',
        config: { mode: 'schedule', repeat: 'DAILY', time: '04:00' },
      },
      {
        id: 'atualizar',
        x: 300,
        y: 0,
        type: 'adguard',
        name: 'Atualizar as listas de bloqueio',
        config: { operation: 'blocklists.refresh', accountId: '' },
      },
    ],
    edges: [{ from: 'quando', to: 'atualizar' }],
  },
  {
    key: 'adguard-allowlists',
    name: 'Atualizar as listas de permissão',
    description:
      'Todos os dias às 4h30 descarrega já as listas de permissão do AdGuard (as ligadas) e diz quantas mudaram. Se uma falhar, o passo falha e fica no registo.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'Todos os dias às 4h30',
        config: { mode: 'schedule', repeat: 'DAILY', time: '04:30' },
      },
      {
        id: 'atualizar',
        x: 300,
        y: 0,
        type: 'adguard',
        name: 'Atualizar as listas de permissão',
        config: { operation: 'allowlists.refresh', accountId: '' },
      },
    ],
    edges: [{ from: 'quando', to: 'atualizar' }],
  },
  {
    key: 'zigbee-dongle-ping',
    name: 'Ping do dongle Zigbee',
    description:
      'De 10 em 10 minutos testa o SONOFF Dongle (o coordenador Zigbee): se não responder, abre um aviso «em baixo» (fecha sozinho quando volta). Se responder mas o Home Assistant/Zigbee2MQTT não estiver ligado a ele, avisa também — e fecha esse aviso quando voltar a ligar. Só lê: nada se muda no dongle.',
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
        id: 'ping',
        x: 300,
        y: 0,
        type: 'ping',
        name: 'Ping ao dongle',
        config: {
          mode: 'apps',
          accountIds: [],
          providers: ['ZIGBEE_DONGLE'],
          attempts: 2,
          retrySeconds: 10,
          title: '{serviço} em baixo',
          notify: true,
          todo: false,
          onlyNew: true,
          closeBack: true,
        },
      },
      {
        id: 'estado',
        x: 600,
        y: 0,
        type: 'zigbeedongle',
        name: 'Estado do dongle',
        config: { operation: 'status.get', accountId: '' },
      },
      {
        id: 'semHa',
        x: 900,
        y: 0,
        type: 'if',
        name: 'Sem Home Assistant ligado?',
        config: { value: '{{estado.haDown}}', op: 'equals', compare: 'true' },
      },
      {
        id: 'avisar',
        x: 1200,
        y: -100,
        type: 'notify',
        name: 'Avisar: Zigbee sem Home Assistant',
        config: {
          kind: 'serviceDown',
          title: 'Zigbee: o Home Assistant não está ligado ao {{estado.name}}',
          message:
            'O {{estado.name}} responde, mas ninguém (Home Assistant ou Zigbee2MQTT) está ligado à porta Zigbee. Os aparelhos Zigbee não respondem até voltar a ligar. Última notificação do dongle: {{estado.lastNotification}}',
          dedupeKey: 'ha-{{estado.ieee}}',
          skipIfExists: true,
        },
      },
      {
        id: 'fechar',
        x: 1200,
        y: 100,
        type: 'notify',
        name: 'Fechar o aviso: o Home Assistant voltou',
        config: { action: 'close', dedupeKey: 'ha-{{estado.ieee}}' },
      },
    ],
    edges: [
      { from: 'quando', to: 'ping' },
      { from: 'ping', to: 'estado' },
      { from: 'estado', to: 'semHa' },
      { from: 'semHa', port: 'sim', to: 'avisar' },
      { from: 'semHa', port: 'nao', to: 'fechar' },
    ],
  },
  {
    key: 'disk-health',
    name: 'Discos com problemas',
    description:
      'De hora a hora lê a saúde dos discos físicos (SMART), das pools ZFS e do storage de cada servidor Proxmox: cada problema abre um aviso («Homelab: disco … em pve» — «17 setores pendentes.»), que se atualiza quando muda e fecha sozinho quando passa. Sem este workflow ligado, os discos não avisam. Só lê: nada muda no Proxmox.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'De hora a hora',
        config: { mode: 'interval', everyMinutes: 60 },
      },
      {
        id: 'discos',
        x: 300,
        y: 0,
        type: 'proxmox',
        name: 'Saúde dos discos',
        config: { operation: 'disks.check', serverIds: [], notify: true },
      },
    ],
    edges: [{ from: 'quando', to: 'discos' }],
  },
  {
    key: 'netbird-peer-down',
    name: 'Peer em baixo no NetBird',
    description:
      'De 10 em 10 minutos vê os peers do NetBird (todos, ou só os dos grupos que puseres no passo): cada peer que fique desligado abre um aviso «em baixo», que fecha sozinho quando ele volta. Só lê: nada muda no NetBird.',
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
        id: 'peers',
        x: 300,
        y: 0,
        type: 'netbird',
        name: 'Peers em baixo',
        config: { operation: 'peers.check', accountId: '', groups: '' },
      },
    ],
    edges: [{ from: 'quando', to: 'peers' }],
  },
];

/**
 * Um "Atualizar uma app" só para uma app ou umas partes dela (Home Assistant, Nextcloud,
 * Forgejo, Dispatcharr, GamesTracker, Immich, ClickHouse, Nginx Proxy Manager, Coolify, PBS, Frigate, Jellyfin, Radarr, Sonarr, Prowlarr, Bazarr, qBittorrent, Gitea Mirror): começa como o "Atualizar o Proxmox", com o nó da app a ver as atualizações e
 * a abrir as novas para estudo.
 */
function appInstallFor(
  base: WorkflowTemplate,
  options: {
    key: string;
    name: string;
    description: string;
    providers: string[];
    parts: string[];
    everyMinutes: number;
    trigger: string;
    window: string;
    /** As partes da app no nó (vazio = a app toda, como no Forgejo). */
    groups: string[];
    /** O nó da app que vê e abre as atualizações (por omissão o do HA). */
    node?:
      | 'homeassistant'
      | 'nextcloud'
      | 'forgejo'
      | 'dispatcharr'
      | 'gametracker'
      | 'immich'
      | 'stirling'
      | 'clickhouse'
      | 'nginx'
      | 'coolify'
      | 'pbs'
      | 'frigate'
      | 'jellyfin'
      | 'mediaapp'
      | 'giteamirror';
    /** O que mais vai na config do nó da app (no Filmes e séries, qual das apps). */
    nodeConfig?: Record<string, unknown>;
  },
): WorkflowTemplate {
  const appNode = options.node ?? 'homeassistant';
  const filter = {
    target: 'apps',
    serverIds: [],
    accountIds: [],
    providers: options.providers,
    parts: options.parts,
  };
  const nodes = structuredClone(base.nodes).map(
    (node): Record<string, unknown> => {
      if (node.id === 'quando') {
        return {
          ...node,
          name: options.trigger,
          config: { mode: 'interval', everyMinutes: options.everyMinutes },
        };
      }
      const config = node.config as Record<string, unknown>;
      return {
        ...node,
        x: Number(node.x) + 840,
        config:
          node.id === 'pegar'
            ? { ...config, ...filter }
            : node.id === 'validacoes'
              ? { ...config, window: options.window }
              : config,
      };
    },
  );
  nodes.splice(
    1,
    0,
    {
      id: 'ver',
      x: 280,
      y: 0,
      type: appNode,
      name: 'Ver atualizações',
      config: {
        operation: 'updates.list',
        onFail: 'continue',
        ...options.nodeConfig,
        accountId: '',
        ...(options.groups.length ? { groups: options.groups } : {}),
      },
    },
    {
      id: 'porAbrir',
      x: 560,
      y: 0,
      type: 'if',
      name: 'Há atualizações novas?',
      config: { value: '{{ver.pending}}', op: 'gt', compare: '0' },
    },
    {
      id: 'abrir',
      x: 840,
      y: -160,
      type: appNode,
      name: 'Abrir para estudo',
      config: {
        operation: 'updates.open',
        ...options.nodeConfig,
        accountId: '',
        ...(options.groups.length ? { groups: options.groups } : {}),
      },
    },
  );
  return {
    ...base,
    key: options.key,
    name: options.name,
    description: options.description,
    nodes,
    edges: [
      { from: 'quando', to: 'ver' },
      { from: 'ver', to: 'porAbrir' },
      { from: 'porAbrir', port: 'sim', to: 'abrir' },
      { from: 'porAbrir', port: 'nao', to: 'pegar' },
      { from: 'abrir', to: 'pegar' },
      ...base.edges.filter((edge) => edge.from !== 'quando'),
    ],
  };
}

const appInstall = WORKFLOW_TEMPLATES.find(
  (template) => template.key === 'app-install',
)!;

WORKFLOW_TEMPLATES.splice(
  WORKFLOW_TEMPLATES.indexOf(appInstall) + 1,
  0,
  {
    key: 'apps-updates',
    serverProject: true,
    name: 'Atualizações das apps',
    description:
      'De 6 em 6 horas vê se há versão nova em todas as apps ligadas (no Home Assistant também o sistema, os add-ons, o HACS, o firmware e as integrações; no Nextcloud também as apps dele) e abre as novas em Espera por estudo, no projeto do servidor, cada uma na sua tarefa. Uma app que falhe (desligada, token recusado, sem resposta) não pára as outras: o erro fica no resumo do passo. Depois vê o Proxmox (se não responder, o erro fica no passo e acaba com um aviso): a versão nova do Proxmox VE e os pacotes do sistema, cada um à parte. As apps que ligares depois entram sozinhas, sem mexer no desenho. Não instala nada: o estudo é do workflow "Estudar as atualizações".',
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
        id: 'abrirApps',
        x: 320,
        y: 0,
        type: 'update',
        name: 'Abrir as novas · todas as apps',
        config: {
          operation: 'update.open',
          target: 'apps',
          serverIds: [],
          accountIds: [],
          providers: [],
          parts: [
            'app',
            'system',
            'addons',
            'hacs',
            'firmware',
            'other',
            'apps',
          ],
        },
      },
      {
        id: 'verProxmox',
        x: 640,
        y: 0,
        type: 'proxmox',
        name: 'Ver atualizações · Proxmox',
        config: {
          operation: 'updates.list',
          serverIds: [],
          kinds: [],
          onFail: 'continue',
        },
      },
      {
        id: 'novasProxmox',
        x: 960,
        y: 0,
        type: 'if',
        name: 'Há novas no Proxmox?',
        config: { value: '{{verProxmox.pending}}', op: 'gt', compare: '0' },
      },
      {
        id: 'abrirProxmox',
        x: 1280,
        y: 0,
        type: 'proxmox',
        name: 'Abrir para estudo · Proxmox',
        config: { operation: 'updates.open', serverIds: [], kinds: [] },
      },
    ],
    edges: [
      // As apps primeiro: o passo não falha por uma app, por isso o Proxmox corre sempre.
      { from: 'quando', to: 'abrirApps' },
      { from: 'abrirApps', to: 'verProxmox' },
      { from: 'verProxmox', to: 'novasProxmox' },
      { from: 'novasProxmox', port: 'sim', to: 'abrirProxmox' },
    ],
  },
  {
    key: 'updates-study',
    serverProject: true,
    name: 'Estudar as atualizações',
    description:
      'Quando entra uma atualização na coluna Espera por estudo, o agente vê a lista inteira (cancela as que não vale a pena estudar, como versões já ultrapassadas ou repetidas, e põe no topo a que vai primeiro), pega na primeira, passa-a para a coluna Study e o agente estuda-a: as notas da versão, a data de lançamento, as issues abertas e as regras do estudo. No fim a tarefa vai para Ready to update (o disparo das instalações instala-a), Voltar a estudar mais tarde, Estudar mais tarde (lançada há menos de 7 dias) ou, se for extremamente urgente, Waiting for reply, com o relatório na tarefa, e se ainda houver mais na coluna recomeça (uma execução por atualização) até a esvaziar. Não instala nada.',
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'Quando entra em Espera por estudo',
        config: { mode: 'column', stateKey: 'study' },
      },
      {
        id: 'primeira',
        x: 300,
        y: 0,
        type: 'if',
        name: 'Primeira volta?',
        config: {
          value: '{{quando.trigger}}',
          op: 'not_equals',
          compare: 'restart',
        },
      },
      {
        id: 'haTrabalho',
        x: 440,
        y: -160,
        type: 'update',
        name: 'Há alguma na coluna?',
        config: { operation: 'update.hasMore', stateKey: 'study' },
      },
      {
        id: 'rever',
        x: 580,
        y: -320,
        type: 'agent',
        name: 'Agente: rever a lista',
        config: {
          agentKey: '',
          tools: REVIEW_TOOLS,
          prompt: STUDY_REVIEW_PROMPT,
        },
      },
      {
        id: 'pegar',
        x: 860,
        y: 0,
        type: 'update',
        name: 'Pegar a próxima da coluna',
        config: { operation: 'update.fromColumn', stateKey: 'study' },
      },
      {
        id: 'nada',
        x: 1220,
        y: 220,
        type: 'stop',
        name: 'Nada para estudar',
        config: { status: 'done', message: 'Nada na coluna' },
      },
      {
        id: 'emEstudo',
        x: 1220,
        y: -120,
        type: 'board',
        name: 'Mover para Study',
        config: {
          operation: 'task.move',
          taskId: '{{pegar.taskId}}',
          stateKey: 'studying',
        },
      },
      {
        id: 'estudo',
        x: 1580,
        y: -120,
        type: 'update',
        name: 'Estudar',
        config: {
          operation: 'update.study',
          updateId: '{{pegar.updateId}}',
          waitHours: 24,
        },
      },
      {
        id: 'falhou',
        x: 1940,
        y: 60,
        type: 'notify',
        name: 'Avisar que o estudo falhou',
        config: {
          title: 'O estudo de {{pegar.label}} falhou',
          message:
            'O estudo falhou e a tarefa {{pegar.task}} fica em Study. O workflow segue para a seguinte.',
        },
      },
      {
        id: 'temMais',
        x: 2300,
        y: -100,
        type: 'update',
        name: 'Tem mais na coluna?',
        config: { operation: 'update.hasMore', stateKey: 'study' },
      },
      {
        id: 'recomecar',
        x: 2660,
        y: -200,
        type: 'stop',
        name: 'Recomeçar o workflow',
        config: { status: 'restart', message: '', maxRestarts: 50 },
      },
      {
        id: 'vazia',
        x: 2660,
        y: 0,
        type: 'stop',
        name: 'Tudo estudado',
        config: { status: 'done', message: 'A coluna ficou vazia' },
      },
    ],
    edges: [
      // Na primeira volta, se houver alguma na coluna, o agente vê a lista inteira: cancela as que não vale a pena estudar e põe no topo a primeira.
      { from: 'quando', to: 'primeira' },
      { from: 'primeira', port: 'sim', to: 'haTrabalho' },
      { from: 'haTrabalho', port: 'sim', to: 'rever' },
      { from: 'haTrabalho', port: 'nao', to: 'nada' },
      { from: 'primeira', port: 'nao', to: 'pegar' },
      { from: 'rever', to: 'pegar' },
      { from: 'pegar', port: 'nada', to: 'nada' },
      { from: 'pegar', port: 'encontrou', to: 'emEstudo' },
      { from: 'emEstudo', to: 'estudo' },
      // O estudo já põe a tarefa na coluna certa: Ready to update, Waiting for reply, Voltar a
      // estudar mais tarde ou, lançada há menos de 7 dias, Estudar mais tarde.
      { from: 'estudo', port: 'feito', to: 'temMais' },
      { from: 'estudo', port: 'maisTarde', to: 'temMais' },
      { from: 'estudo', port: 'cancelada', to: 'temMais' },
      { from: 'estudo', port: 'falhou', to: 'falhou' },
      { from: 'falhou', to: 'temMais' },
      { from: 'temMais', port: 'sim', to: 'recomecar' },
      { from: 'temMais', port: 'nao', to: 'vazia' },
    ],
  },
  {
    key: 'ready-install-nightly',
    serverProject: true,
    name: 'Instalar o que está em Ready to update (03:00)',
    description:
      'Todos os dias às 03:00 pega, uma de cada vez, nas atualizações que estão em Ready to update (apps e o host Proxmox) e instala-as sem te perguntar nada: as validações (até às 06:00, sem outra a instalar, espaço livre; sem aprovações extra para major, kernel ou versão nova do PVE), snapshot antes, instalar e verificar. Se alguma coisa falhar, a tarefa vai para Failed com o motivo e recebes o aviso; para tentar outra vez, põe-na de novo em Ready to update. O que passar das 06:00 fica para a noite seguinte. O host Proxmox nunca é reiniciado. Se o projeto das atualizações não tiver as colunas (Ready to update, In progress, Verifying, Done, Failed), criam-se na divisão delas.',
    columns: ['ready', 'in_progress', 'verifying', 'done', 'failed'],
    nodes: [
      {
        id: 'quando',
        x: 0,
        y: 0,
        type: 'trigger',
        name: 'Todos os dias às 03:00',
        config: { mode: 'schedule', repeat: 'DAILY', time: '03:00' },
      },
      {
        id: 'pegar',
        x: 320,
        y: 0,
        type: 'update',
        name: 'Pegar a próxima em Ready to update',
        config: { operation: 'update.fromColumn', stateKey: 'ready' },
      },
      {
        id: 'nada',
        x: 680,
        y: 220,
        type: 'stop',
        name: 'Nada para instalar',
        config: { status: 'done', message: 'Nada em Ready to update' },
      },
      {
        id: 'validacoes',
        x: 680,
        y: -60,
        type: 'update',
        name: 'Validações',
        config: {
          operation: 'update.checks',
          updateId: '{{pegar.updateId}}',
          window: '03:00-06:00',
          outsideWindow: 'stop',
          minFreeGb: 5,
          kernelApproval: false,
          pveApproval: false,
          majorApproval: false,
          onProblem: 'fail',
        },
      },
      {
        id: 'tarde',
        x: 1040,
        y: 220,
        type: 'stop',
        name: 'Passou das 06:00',
        config: {
          status: 'done',
          message: 'Fora da janela: o resto fica para amanhã às 03:00',
        },
      },
      {
        id: 'instalar',
        x: 1040,
        y: -160,
        type: 'update',
        name: 'Instalar e verificar',
        config: {
          operation: 'update.install',
          updateId: '{{pegar.updateId}}',
          waitHours: 12,
          onProblem: 'fail',
        },
      },
      {
        id: 'temMais',
        x: 1400,
        y: -60,
        type: 'update',
        name: 'Tem mais em Ready to update?',
        config: { operation: 'update.hasMore', stateKey: 'ready' },
      },
      {
        id: 'recomecar',
        x: 1760,
        y: -160,
        type: 'stop',
        name: 'Recomeçar o workflow',
        config: { status: 'restart', message: '', maxRestarts: 50 },
      },
      {
        id: 'vazia',
        x: 1760,
        y: 40,
        type: 'stop',
        name: 'Tudo instalado',
        config: { status: 'done', message: 'Ready to update ficou vazia' },
      },
    ],
    edges: [
      { from: 'quando', to: 'pegar' },
      { from: 'pegar', port: 'nada', to: 'nada' },
      { from: 'pegar', port: 'encontrou', to: 'validacoes' },
      { from: 'validacoes', port: 'passou', to: 'instalar' },
      // Com "Se falhar: Failed" a tarefa já foi para Failed, com o motivo: segue para a seguinte.
      { from: 'validacoes', port: 'falhou', to: 'temMais' },
      { from: 'validacoes', port: 'foraDaJanela', to: 'tarde' },
      // A tarefa acompanha o estado sozinha: Done, ou Failed com o aviso.
      { from: 'instalar', port: 'feito', to: 'temMais' },
      { from: 'instalar', port: 'falhou', to: 'temMais' },
      { from: 'instalar', port: 'precisaDeTi', to: 'temMais' },
      { from: 'temMais', port: 'sim', to: 'recomecar' },
      { from: 'temMais', port: 'nao', to: 'vazia' },
    ],
  },
  appInstallFor(appInstall, {
    key: 'ha-install',
    name: 'Atualizar o Home Assistant',
    description:
      'De 6 em 6 horas o nó do Home Assistant vê se há versão nova do próprio HA (Core, Supervisor e OS) e abre as novas em Espera por estudo. Depois pega numa de cada vez: o agente estuda, pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o Core reinicia e o OS reinicia a máquina; salto major só com a tua aprovação) e o Home Assistant instala-a com backup e verifica.',
    providers: ['HOME_ASSISTANT'],
    parts: ['app', 'system'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: ['system'],
  }),
  appInstallFor(appInstall, {
    key: 'ha-apps-install',
    name: 'Atualizar as apps do Home Assistant',
    description:
      'De hora a hora o nó do Home Assistant vê se há versão nova das apps (add-ons) e abre as novas em Espera por estudo. Depois pega numa de cada vez: o agente estuda, pergunta-te quando é preciso, as validações passam (salto major só com a tua aprovação) e o Home Assistant instala-a com backup e verifica.',
    providers: ['HOME_ASSISTANT'],
    parts: ['addons'],
    everyMinutes: 60,
    trigger: 'De hora a hora',
    window: '',
    groups: ['addons'],
  }),
  appInstallFor(appInstall, {
    key: 'nextcloud-install',
    name: 'Atualizar o Nextcloud',
    description:
      'De 6 em 6 horas o nó do Nextcloud vê se há versão nova do próprio Nextcloud e abre-a em Espera por estudo. Depois: o agente estuda, pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o Nextcloud fica em manutenção durante o occ upgrade; salto major só com a tua aprovação) e instala-a na máquina do Nextcloud (Apps ligadas → Nextcloud → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Nextcloud.',
    providers: ['NEXTCLOUD'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: ['server'],
    node: 'nextcloud',
  }),
  appInstallFor(appInstall, {
    key: 'nextcloud-apps-install',
    name: 'Atualizar as apps do Nextcloud',
    description:
      'De hora a hora o nó do Nextcloud vê se há versão nova das apps dele (Calendar, Tasks, Talk…) na App Store e abre cada uma em Espera por estudo, na sua tarefa. Depois pega numa de cada vez: o agente estuda, pergunta-te quando é preciso, as validações passam (salto major só com a tua aprovação) e instala-a com o occ app:update na máquina do Nextcloud, com snapshot antes e volta ao snapshot se falhar.',
    providers: ['NEXTCLOUD'],
    parts: ['apps'],
    everyMinutes: 60,
    trigger: 'De hora a hora',
    window: '',
    groups: ['apps'],
    node: 'nextcloud',
  }),
  appInstallFor(appInstall, {
    key: 'forgejo-install',
    name: 'Atualizar o Forgejo',
    description:
      'De 6 em 6 horas o nó do Forgejo vê se há versão nova do Forgejo e abre-a em Espera por estudo. Depois: o agente estuda (o guia de migração das versões pelo meio), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o Forgejo reinicia e migra a base de dados; salto major só com a tua aprovação) e instala-a na máquina do Forgejo (Apps ligadas → Forgejo → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Forgejo (sem CI a correr; no fim os repositórios e os runners respondem).',
    providers: ['FORGEJO'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'forgejo',
  }),
  appInstallFor(appInstall, {
    key: 'dispatcharr-install',
    name: 'Atualizar o Dispatcharr',
    description:
      'De 6 em 6 horas o nó do Dispatcharr vê se há versão nova do Dispatcharr e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o contentor reinicia e corta os streams a quem estiver a ver; salto major só com a tua aprovação) e instala-a na máquina do Dispatcharr (Apps ligadas → Dispatcharr → Onde corre) com docker compose pull e up -d, com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Dispatcharr (backup dele antes, ninguém a ver nem gravações a decorrer; no fim a versão, os canais e os streams batem certo).',
    providers: ['DISPATCHARR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'dispatcharr',
  }),
  appInstallFor(appInstall, {
    key: 'gametracker-install',
    name: 'Atualizar o GamesTracker',
    description:
      'De 6 em 6 horas o nó do GamesTracker vê se há versão nova do GamesTracker e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque a app reinicia; salto major só com a tua aprovação) e instala-a na máquina do GamesTracker (Apps ligadas → GamesTracker → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do GamesTracker (backup dele antes; no fim o /api/health diz a versão nova e a prateleira responde).',
    providers: ['GAMETRACKER'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'gametracker',
  }),
  appInstallFor(appInstall, {
    key: 'immich-install',
    name: 'Atualizar o Immich',
    description:
      'De 6 em 6 horas o nó do Immich vê se há versão nova do Immich e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as mudanças ao docker-compose.yml e ao .env), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque os contentores reiniciam e a base de dados migra; salto major só com a tua aprovação) e instala-a na máquina do Immich (Apps ligadas → Immich → Onde corre) com docker compose pull e up -d, com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Immich (backup da base de dados antes, sem uploads nem tarefas pesadas a correr; no fim a versão, as fotos e as filas batem certo).',
    providers: ['IMMICH'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'immich',
  }),
  appInstallFor(appInstall, {
    key: 'clickhouse-install',
    name: 'Atualizar o ClickHouse',
    description:
      'De 6 em 6 horas o nó do ClickHouse vê se há correção nova da linha instalada e abre-a em Espera por estudo (mudar de linha, com mudanças incompatíveis, fica para a recomendação do estudo). Depois: o agente estuda (as notas das versões pelo meio), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o servidor reinicia e as consultas param; salto major só com a tua aprovação) e instala-a na máquina do ClickHouse (Apps ligadas → ClickHouse → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do ClickHouse (no fim a versão e as bases de dados respondem).',
    providers: ['CLICKHOUSE'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'clickhouse',
  }),
  appInstallFor(appInstall, {
    key: 'nginx-install',
    name: 'Atualizar o Nginx Proxy Manager',
    description:
      'De 6 em 6 horas o nó do Nginx Proxy Manager vê se há versão nova do NPM e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o proxy reinicia e todos os sites atrás dele caem uns segundos; salto major só com a tua aprovação) e instala-a na máquina do NPM (Apps ligadas → Nginx Proxy Manager → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Nginx Proxy Manager (no fim a versão, os proxy hosts e os certificados respondem).',
    providers: ['NGINX_PROXY_MANAGER'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'nginx',
  }),
  appInstallFor(appInstall, {
    key: 'coolify-install',
    name: 'Atualizar o Coolify',
    description:
      'De 6 em 6 horas o nó do Coolify vê se há versão nova do Coolify e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o Coolify reinicia o painel e o proxy dele, e as apps que publica podem cair uns segundos; salto major só com a tua aprovação) e instala-a na máquina do Coolify (Apps ligadas → Coolify → Onde corre), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Coolify (no fim a versão, os servidores e os recursos respondem).',
    providers: ['COOLIFY'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'coolify',
  }),
  appInstallFor(appInstall, {
    key: 'pbs-install',
    name: 'Atualizar o PBS',
    description:
      'De 6 em 6 horas o nó do PBS vê se há versão nova do Proxmox Backup Server (no repositório apt da Proxmox, na mesma major) e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, longe dos backups da noite que estejam a correr; salto major só com a tua aprovação, porque é uma migração de Debian) e instala-a na máquina do PBS (Apps ligadas → PBS → Onde corre), com snapshot antes e volta ao snapshot se falhar (no fim a versão e os datastores respondem).',
    providers: ['PBS'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'pbs',
  }),
  appInstallFor(appInstall, {
    key: 'frigate-install',
    name: 'Atualizar o Frigate',
    description:
      'De 6 em 6 horas o nó do Frigate vê se há versão nova do Frigate e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as mudanças à configuração e aos detetores), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o contentor reinicia e as câmaras deixam de gravar uns minutos; salto de versão com breaking changes só com a tua aprovação) e instala-a na máquina do Frigate (Apps ligadas → Frigate → Onde corre) com docker compose pull e up -d, com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Frigate (cópia do config.yml antes; no fim a versão e todas as câmaras com imagem).',
    providers: ['FRIGATE'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'frigate',
  }),
  appInstallFor(appInstall, {
    key: 'jellyfin-install',
    name: 'Atualizar o Jellyfin',
    description:
      'De 6 em 6 horas o nó do Jellyfin vê se há versão nova do Jellyfin e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes, as migrações da base de dados e os plugins que deixam de funcionar), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o servidor reinicia e quem estiver a ver perde a reprodução; salto major só com a tua aprovação) e instala-a na máquina do Jellyfin (Apps ligadas → Jellyfin → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar, seguindo as regras do Jellyfin (cópia da pasta de dados antes, ninguém a ver; no fim a versão, as bibliotecas e os plugins batem certo).',
    providers: ['JELLYFIN'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'jellyfin',
  }),
  appInstallFor(appInstall, {
    key: 'radarr-install',
    name: 'Atualizar o Radarr',
    description:
      'De 6 em 6 horas o nó Filmes e séries vê se há versão nova do Radarr e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque os downloads e as pesquisas param enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do Radarr (Apps ligadas → Radarr → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar (no fim a versão, os filmes e os avisos de saúde batem certo).',
    providers: ['RADARR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'mediaapp',
    nodeConfig: { app: 'RADARR' },
  }),
  appInstallFor(appInstall, {
    key: 'sonarr-install',
    name: 'Atualizar o Sonarr',
    description:
      'De 6 em 6 horas o nó Filmes e séries vê se há versão nova do Sonarr e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque os downloads e as pesquisas param enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do Sonarr (Apps ligadas → Sonarr → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar (no fim a versão, as séries e os avisos de saúde batem certo).',
    providers: ['SONARR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'mediaapp',
    nodeConfig: { app: 'SONARR' },
  }),
  appInstallFor(appInstall, {
    key: 'prowlarr-install',
    name: 'Atualizar o Prowlarr',
    description:
      'De 6 em 6 horas o nó Filmes e séries vê se há versão nova do Prowlarr e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque o Radarr e o Sonarr ficam sem indexadores enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do Prowlarr (Apps ligadas → Prowlarr → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar (no fim a versão, os indexadores e as apps sincronizadas batem certo).',
    providers: ['PROWLARR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'mediaapp',
    nodeConfig: { app: 'PROWLARR' },
  }),
  appInstallFor(appInstall, {
    key: 'bazarr-install',
    name: 'Atualizar o Bazarr',
    description:
      'De 6 em 6 horas o nó Filmes e séries vê se há versão nova do Bazarr e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque as legendas param enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do Bazarr (Apps ligadas → Bazarr → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar (no fim a versão, os fornecedores e a ligação ao Radarr e ao Sonarr batem certo).',
    providers: ['BAZARR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'mediaapp',
    nodeConfig: { app: 'BAZARR' },
  }),
  appInstallFor(appInstall, {
    key: 'qbittorrent-install',
    name: 'Atualizar o qBittorrent',
    description:
      'De 6 em 6 horas o nó Filmes e séries vê se há versão nova do qBittorrent e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes e as migrações da base de dados), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque os torrents param enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do qBittorrent (Apps ligadas → qBittorrent → Onde corre) da forma como lá está instalado (imagem Docker ou pacote), com snapshot antes e volta ao snapshot se falhar (no fim a versão, o login da WebUI e os torrents a retomar batem certo).',
    providers: ['QBITTORRENT'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'mediaapp',
    nodeConfig: { app: 'QBITTORRENT' },
  }),
  appInstallFor(appInstall, {
    key: 'gitea-mirror-install',
    name: 'Atualizar o Gitea Mirror',
    description:
      'De 6 em 6 horas o nó do Gitea Mirror vê se há versão nova do Gitea Mirror e abre-a em Espera por estudo. Depois: o agente estuda (as notas das versões pelo meio, as breaking changes, as migrações da base de dados e as mudanças na configuração), pergunta-te quando é preciso, as validações passam (janela 02:00–06:00, porque os espelhos param enquanto reinicia; salto major só com a tua aprovação) e instala-a na máquina do Gitea Mirror (Apps ligadas → Gitea Mirror → Onde corre) da forma como lá está instalado (imagem Docker ou script), com snapshot antes e volta ao snapshot se falhar (no fim a versão, a base de dados e os espelhos sem falhas novas batem certo).',
    providers: ['GITEA_MIRROR'],
    parts: ['app'],
    everyMinutes: 360,
    trigger: 'De 6 em 6 horas',
    window: '02:00-06:00',
    groups: [],
    node: 'giteamirror',
  }),
);

/**
 * Os passos "Mover tarefa para coluna" dos modelos de instalação: o MyHomeLab não muda as
 * tarefas de coluna sozinho, por isso cada fase (estudo, decisão, instalação, fim) passa a
 * tarefa para a coluna com a ligação certa. As colunas escolhem-se ao criar o workflow
 * (`stateKey`) e ele muda-as em cada passo.
 */
const INSTALL_MOVES: { from: string; port: string; key: string }[] = [
  { from: 'pegar', port: 'estudar', key: 'studying' },
  { from: 'estudo', port: 'feito', key: 'studied' },
  { from: 'estudo', port: 'cancelada', key: 'cancelled' },
  { from: 'pegar', port: 'decidir', key: 'waiting' },
  { from: 'decisao', port: 'aprovou', key: 'ready' },
  { from: 'decisao', port: 'recusou', key: 'cancelled' },
  { from: 'decisao', port: 'maisTarde', key: 'later' },
  { from: 'validacoes', port: 'passou', key: 'in_progress' },
  { from: 'validacoes', port: 'falhou', key: 'waiting' },
  { from: 'instalar', port: 'feito', key: 'done' },
  { from: 'instalar', port: 'falhou', key: 'failed' },
  { from: 'instalar', port: 'precisaDeTi', key: 'waiting' },
];

/** Espaço entre os passos, para caber um "Mover" entre cada dois. */
const MOVE_SPREAD = 1.6;

function withInstallMoves(template: WorkflowTemplate): WorkflowTemplate {
  const nodes: Record<string, unknown>[] = template.nodes.map((node) => ({
    ...node,
    x: Math.round(Number(node.x ?? 0) * MOVE_SPREAD),
  }));
  const at = (id: string) => nodes.find((node) => node.id === id);
  const edges: WorkflowTemplate['edges'] = [];
  for (const edge of template.edges) {
    const move = INSTALL_MOVES.find(
      (item) => item.from === edge.from && item.port === edge.port,
    );
    const from = at(edge.from);
    const to = at(edge.to);
    if (!move || !from || !to) {
      edges.push(edge);
      continue;
    }
    const id = `mover_${edge.from}_${edge.port}`;
    const column = UPDATE_STATES.find((state) => state.key === move.key);
    const x = Math.round((Number(from.x) + Number(to.x)) / 2);
    let y = Math.round((Number(from.y) + Number(to.y)) / 2);
    // Se o lugar já tem um passo, desce até haver espaço.
    while (
      nodes.some(
        (node) =>
          Math.abs(Number(node.x) - x) < 250 &&
          Math.abs(Number(node.y) - y) < 80,
      )
    ) {
      y += 100;
    }
    nodes.push({
      id,
      x,
      y,
      type: 'board',
      name: `Mover para ${column?.name ?? move.key}`,
      config: {
        operation: 'task.move',
        taskId: '{{pegar.taskId}}',
        stateKey: move.key,
      },
    });
    edges.push({ from: edge.from, port: edge.port, to: id });
    edges.push({ from: id, to: edge.to });
  }
  return { ...template, nodes, edges };
}

for (const key of [
  'proxmox-install',
  'app-install',
  'ha-install',
  'ha-apps-install',
  'nextcloud-install',
  'nextcloud-apps-install',
  'forgejo-install',
  'dispatcharr-install',
  'gametracker-install',
  'immich-install',
  'clickhouse-install',
  'nginx-install',
  'coolify-install',
  'pbs-install',
  'frigate-install',
  'jellyfin-install',
  'radarr-install',
  'sonarr-install',
  'prowlarr-install',
  'bazarr-install',
  'qbittorrent-install',
  'gitea-mirror-install',
]) {
  const index = WORKFLOW_TEMPLATES.findIndex((item) => item.key === key);
  if (index >= 0) {
    WORKFLOW_TEMPLATES[index] = withInstallMoves(WORKFLOW_TEMPLATES[index]);
  }
}
