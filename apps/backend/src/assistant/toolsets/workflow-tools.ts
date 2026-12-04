import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import { lisbonLabel } from 'src/agent-schedule/helpers/nextRunAt';
import { Workflow } from 'src/generated/prisma/client/client';
import { WorkflowInput } from 'src/workflow/workflow.service';
import {
  NODE_LABELS,
  WorkflowEdge,
  WorkflowNode,
} from 'src/workflow/workflow.types';

const WORKFLOW = {
  type: 'string' as const,
  description: 'O workflow: o id (de workflow_list) ou o nome.',
};

const NODES_HELP = [
  'Os nós (nodes): [{ id, type, name, note?, config }]. id curto e único, só letras, números, "_" e "-" (ex.: "ler"); o primeiro é sempre um, e só um, "trigger". Tipos e config:',
  '- trigger (Quando): { mode: "manual" | "interval" | "schedule" | "gmail" } — interval: { everyMinutes: 5–1440 }; schedule: { repeat: "DAILY" | "WEEKLY" | "MONTHLY" | "ONCE", time: "HH:mm" (Lisboa), weekday: 1–7, monthDay: 1–31, runAt: ISO }; gmail ("Email novo"): { accountIds?: [], query?: pesquisa do Gmail (ex.: "from:banco"), pollMinutes?: 1–60, batch?: true = uma execução com todos os emails novos (dá emails, count, text), skipOwn?: false para não ignorar os emails da própria conta }. Dá date, time e, no gmail, o email (id, accountId, from, subject, snippet, email, text).',
  '- gmail (sem IA): { operation, accountIds?: [ids das contas Gmail; vazio = todas] }. Operações: message.getMany { scope: "today" | "unread" | "inbox" | "query", query?, max?, full? } (dá count, emails, text) · message.get { messages } · message.send { to, cc?, subject, text } · message.reply { messages, text } · draft.create { to, subject, text } · message.addLabel / message.removeLabel { messages, label: "Pai/Filho" } · message.markRead · message.markUnread · message.archive · message.star · message.trash { messages } · label.getMany · label.create { label } · rules.run (correr as regras). "messages" é uma ficha com os emails: "{{quando.email}}" (o do gatilho) ou "{{ler.emails}}" (os de um Ler emails). Envios: no máximo settings.maxSendsPerDay por dia (por omissão 30).',
  '- ai (IA rápida, sem ferramentas — barata): { task: "text" | "classify" | "extract", prompt?, docIds?, input?: o que analisar ("{{quando.text}}") }. text: { question?: pergunta sim/não } → dá text e decision ("sim" | "nao"). classify: { categories: [{ port, name, description }] } → uma saída por categoria (o port, curto e fixo, ex.: "c1") mais "outro"; dá category. extract: { fields: [{ name, description }] } → dá cada campo.',
  '- agent (um agente da equipa, com as ferramentas, os docs e a memória dele — só quando o passo tem de agir): { agentKey?, prompt, docIds?, question? } — dá text e decision.',
  '- if (Se, sem IA): { value: "{{no.campo}}", op: equals | not_equals | contains | not_contains | gt | gte | lt | lte | empty | not_empty, compare } — saídas "sim" e "nao".',
  '- switch (Escolher caminho, sem IA): { value, cases: [{ port, name, op, compare }] } — uma saída por caso (o port) mais "outro".',
  '- filter (Filtrar, sem IA): { items: "{{ler.emails}}", field: "from" | "subject" | … , op, compare } — saídas "out" (sobrou algum) e "vazio"; dá items, count, text.',
  '- forEach (Para cada): { items: "{{ler.emails}}", max?: 1–100 } — saída "item" corre os passos ligados uma vez por item (com {{<id>.item}} e {{<id>.index}}); saída "out" segue logo.',
  '- stop (Parar): { status: "done" | "failed", message } — acaba a execução.',
  '- notify (Notificar): { title, message }. chat (Pôr no chat): { title, message, conversation: "new" | "same" }.',
  '- todo (tarefa nas Tarefas): { listId, title, notes }. board (tarefa num projeto): { projectId, stateId?, assignee?: chave do agente ou "user", title, description }.',
  '- wait (Esperar): { amount, unit: "minutes" | "hours" | "days" }.',
  'Qualquer nó: config.retries (0–5), config.retryMinutes e config.timeoutMinutes (1–120). Nos textos, "{{no.campo}}" põe o que um nó de trás deu (ex.: "{{resumir.text}}", "{{quando.subject}}"). Um passo com vários "pais" espera por todos os ramos que podem chegar.',
  'As ligações (edges): [{ from, port, to }] — port "out" (o normal), "sim"/"nao" (do Se), o port de uma categoria ou caso, "item"/"out" (Para cada), "out"/"vazio" (Filtrar) ou "erro" (se o nó falhar). Nada liga ao trigger e não há ciclos.',
].join('\n');

const FIELDS = {
  name: {
    type: 'string' as const,
    description: 'Curto (ex.: "Resumo do dia").',
  },
  description: {
    type: 'string' as const,
    description: 'Para que serve, numa ou duas frases.',
  },
  prompt: {
    type: 'string' as const,
    description:
      'O prompt geral: vale para todos os passos de agente (ex.: "português europeu, direto").',
  },
  agent: {
    type: 'string' as const,
    description: 'A chave do agente por defeito dos passos de agente.',
  },
  project: {
    type: 'string' as const,
    description: 'O id do projeto (vazio = solto, sem projeto).',
  },
  doc_ids: {
    type: 'array' as const,
    items: { type: 'string' as const },
    description: 'Os documentos gerais que todos os passos de agente leem.',
  },
  nodes: {
    type: 'array' as const,
    items: { type: 'object' as const },
    description: NODES_HELP,
  },
  edges: { type: 'array' as const, items: { type: 'object' as const } },
  max_parallel: {
    type: 'integer' as const,
    description: 'Quantas execuções ao mesmo tempo (1–10; por omissão 1).',
  },
  settings: {
    type: 'object' as const,
    description:
      'As regras do workflow: { maxSendsPerDay (emails por dia, por omissão 30; 0 = sem limite), quietFrom e quietTo ("HH:mm", horas de silêncio para os gatilhos "De X em X" e "Email novo"), retentionDays (dias que as execuções ficam guardadas, por omissão 30) }.',
  },
};

interface ToolInput {
  workflow?: string;
  name?: string;
  description?: string;
  prompt?: string;
  agent?: string;
  project?: string;
  doc_ids?: string[];
  nodes?: unknown[];
  edges?: unknown[];
  max_parallel?: number;
  settings?: Record<string, unknown>;
  enabled?: boolean;
  status?: string;
}

const toInput = (input: ToolInput): WorkflowInput => ({
  name: input.name,
  description: input.description,
  prompt: input.prompt,
  agentKey: input.agent,
  projectId: input.project === undefined ? undefined : input.project || null,
  docIds: input.doc_ids,
  nodes: input.nodes,
  edges: input.edges,
  maxParallel: input.max_parallel,
  settings: input.settings,
});

const failure = (error: unknown) =>
  `Não deu: ${error instanceof Error ? error.message : String(error)}`;

/** O workflow em texto: os nós (com a config) e as ligações. */
const describe = (workflow: Workflow) => {
  const nodes = workflow.nodes as unknown as WorkflowNode[];
  const edges = workflow.edges as unknown as WorkflowEdge[];
  return [
    `«${workflow.name}» (${workflow.id}) · ${workflow.enabled ? 'ligado' : 'desligado'}${workflow.nextRunAt ? ` · próxima ${lisbonLabel(workflow.nextRunAt)}` : ''}`,
    workflow.description ? `Para quê: ${workflow.description}` : null,
    workflow.prompt ? `Prompt geral: ${workflow.prompt}` : null,
    workflow.agentKey ? `Agente por defeito: ${workflow.agentKey}` : null,
    workflow.docIds.length
      ? `Documentos gerais: ${workflow.docIds.join(', ')}`
      : null,
    'Nós:',
    ...nodes.map(
      (node) =>
        `- ${node.id} · ${NODE_LABELS[node.type] ?? node.type} «${node.name}» ${JSON.stringify(node.config)}${node.note ? ` — nota: ${node.note}` : ''}`,
    ),
    'Ligações:',
    ...(edges.length
      ? edges.map((edge) => `- ${edge.from} --${edge.port}--> ${edge.to}`)
      : ['(nenhuma)']),
  ]
    .filter((line) => line !== null)
    .join('\n');
};

/**
 * Os workflows pelo Jarvis: ver, criar e mudar o desenho, correr e ver as execuções. O que
 * um agente cria fica desligado (rascunho) até ele dizer no chat para ligar.
 */
export function buildWorkflowTools(context: AgentContext): AgentTool[] {
  const agentKey = context.agentKey ?? 'ceo';
  const withUser = () => userWroteThisTurn(context.source);

  return [
    {
      name: 'workflow_list',
      description:
        'Os workflows (página Workflows): o nome, o projeto, se está ligado, a próxima vez e a última execução.',
      inputSchema: { type: 'object', properties: {} },
      handler: async () => {
        const workflows = await context.workflows.list(context.userId);
        if (!workflows.length) return 'Ainda não há workflows.';
        return workflows
          .map(
            (workflow) =>
              `- «${workflow.name}» (${workflow.id}) · ${workflow.project?.name ?? 'sem projeto'} · ${workflow.enabled ? 'ligado' : 'desligado'}${workflow.nextRunAt ? ` · próxima ${lisbonLabel(workflow.nextRunAt)}` : ''}${workflow.lastRun ? ` · última ${lisbonLabel(workflow.lastRun.startedAt)} ${workflow.lastRun.status}` : ''}`,
          )
          .join('\n');
      },
    },
    {
      name: 'workflow_get',
      description:
        'Um workflow por inteiro: o prompt, os documentos, os nós com a config e as ligações.',
      inputSchema: {
        type: 'object',
        properties: { workflow: WORKFLOW },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await context.workflows.findForAgent(
          context.userId,
          input.workflow ?? '',
        );
        return typeof found === 'string' ? found : describe(found);
      },
    },
    {
      name: 'workflow_create',
      description:
        'Cria um workflow (um desenho de passos: um "Quando", ações fixas sem IA, passos de agente, condições, esperas). Fica DESLIGADO, como rascunho: diz-lhe o que criaste e pergunta se o liga. Usa ações fixas sempre que o passo não precisa de pensar (ler emails, correr regras, notificar); o agente só onde é preciso decidir ou escrever.',
      inputSchema: {
        type: 'object',
        properties: FIELDS,
        required: ['name', 'nodes', 'edges'],
      },
      handler: async (input: ToolInput) => {
        try {
          const workflow = await context.workflows.create(
            context.userId,
            { ...toInput(input), enabled: false },
            agentKey,
          );
          return `Criado (desligado): ${describe(workflow)}\nEle vê-o e edita-o em Workflows.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_update',
      description:
        'Muda um workflow: o que mandares substitui (nodes e edges vão sempre inteiros, lê-os antes com workflow_get). enabled liga ou desliga — só quando ele o pedir agora no chat.',
      inputSchema: {
        type: 'object',
        properties: {
          workflow: WORKFLOW,
          ...FIELDS,
          enabled: { type: 'boolean' as const },
        },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await context.workflows.findForAgent(
          context.userId,
          input.workflow ?? '',
        );
        if (typeof found === 'string') return found;
        if (!withUser()) {
          return 'Recusado: os workflows só mudam com ele no chat. Propõe-lhe a mudança no aviso.';
        }
        try {
          const workflow = await context.workflows.update(
            context.userId,
            found.id,
            {
              ...toInput(input),
              ...(input.enabled !== undefined
                ? { enabled: input.enabled }
                : {}),
            },
          );
          return `Mudado: ${describe(workflow)}`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_run',
      description:
        'Corre um workflow agora (mesmo desligado), quando ele pede. Ele acompanha em Workflows → Execuções.',
      inputSchema: {
        type: 'object',
        properties: { workflow: WORKFLOW },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await context.workflows.findForAgent(
          context.userId,
          input.workflow ?? '',
        );
        if (typeof found === 'string') return found;
        if (!withUser())
          return 'Recusado: só corre à mão quando ele pede no chat.';
        try {
          const run = await context.workflows.startRun(
            context.userId,
            found.id,
            'jarvis',
          );
          return `A correr: execução ${run.id} de «${found.name}». Começa em segundos; o resultado fica em Workflows → Execuções.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_runs',
      description:
        'As execuções (de um workflow, ou de todos): o estado, onde está ou como acabou, e o erro. Com run, o pormenor de uma: cada passo, o que deu e o erro.',
      inputSchema: {
        type: 'object',
        properties: {
          workflow: WORKFLOW,
          run: {
            type: 'string' as const,
            description: 'O id de uma execução, para o pormenor.',
          },
          status: {
            type: 'string' as const,
            description:
              'Filtrar: QUEUED, RUNNING, WAITING, DONE, FAILED, CANCELLED (vários separados por vírgula).',
          },
        },
      },
      handler: async (input: ToolInput & { run?: string }) => {
        if (input.run) {
          try {
            const run = await context.workflows.run(context.userId, input.run);
            return [
              `Execução ${run.id} de «${run.workflow.name}» · ${run.status} · começou ${lisbonLabel(run.startedAt)}${run.error ? ` · erro: ${run.error}` : ''}`,
              ...run.steps.map(
                (step) =>
                  `- ${step.nodeName} (${step.nodeId}) · ${step.status}${step.port && step.port !== 'out' ? ` → ${step.port}` : ''} · ${step.summary ?? ''}${step.error ? ` · erro: ${step.error}` : ''}`,
              ),
            ].join('\n');
          } catch (error) {
            return failure(error);
          }
        }
        let workflowId: string | undefined;
        if (input.workflow) {
          const found = await context.workflows.findForAgent(
            context.userId,
            input.workflow,
          );
          if (typeof found === 'string') return found;
          workflowId = found.id;
        }
        const runs = await context.workflows.runs(context.userId, {
          workflowId,
          status: input.status,
        });
        if (!runs.length) return 'Sem execuções.';
        return runs
          .slice(0, 30)
          .map(
            (run) =>
              `- ${run.id} · «${run.workflow.name}» · ${run.status} · ${lisbonLabel(run.startedAt)} · ${run.steps[0] ? `${run.steps[0].nodeName}: ${run.steps[0].summary ?? run.steps[0].status}` : ''}${run.error ? ` · erro: ${run.error}` : ''}`,
          )
          .join('\n');
      },
    },
  ];
}
