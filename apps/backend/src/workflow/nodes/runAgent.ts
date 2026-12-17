import { externalData } from 'src/agent/helpers/externalData';
import { assertAutomaticBudget } from 'src/ai-credential/helpers/assertAutomaticBudget';
import { renderTemplate } from '../helpers/renderTemplate';
import { TOKEN_SOURCE } from '../helpers/templateToken';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

const DOC_MAX = 15_000;
const DOCS_MAX = 40_000;
const DATA_MAX = 24_000;
export const DECISION_LINE =
  /^\s*\**DECIS[ÃA]O\**\s*:\s*\**\s*(sim|n[ãa]o)\b.*$/im;

/**
 * O que os nós de trás deram, em texto (o "text" de cada um, se tiver). Vai dentro da
 * marca dos dados de fora: pode trazer o texto de emails, que nunca são ordens.
 */
const previousData = (context: NodeContext) => {
  const blocks = Object.entries(context.outputs)
    .filter(([id]) => id !== context.node.id)
    .map(([id, output]) => {
      const full =
        typeof output.text === 'string'
          ? output.text
          : JSON.stringify(output, null, 1);
      const body =
        full.length > DATA_MAX - 500
          ? `${full.slice(0, DATA_MAX - 500)}…`
          : full;
      return `### ${context.names[id] ?? id} (${id})\n${externalData(`passo ${context.names[id] ?? id}`, body)}`;
    });
  const kept: string[] = [];
  let size = 0;
  for (const block of [...blocks].reverse()) {
    if (size + block.length > DATA_MAX) {
      if (!kept.length) kept.push(block);
      break;
    }
    kept.unshift(block);
    size += block.length;
  }
  return kept.join('\n\n');
};

/** O máximo de texto que vai num pedido à IA (cerca de 15 mil tokens). */
const TEXT_MAX = 60_000;

/** Corta o texto que vai para a IA (100 emails com o texto todo davam quase 1 MB). */
export const capText = (text: string) =>
  text.length > TEXT_MAX
    ? `${text.slice(0, TEXT_MAX)}\n… (cortado: eram ${text.length} caracteres)`
    : text;

/** Os documentos ligados ao workflow e ao nó, com o texto. */
const linkedDocs = async (context: NodeContext) => {
  const ids = [
    ...new Set([...context.workflow.docIds, ...configList(context, 'docIds')]),
  ];
  if (!ids.length) return '';
  const docs = await context.deps.prisma.doc.findMany({
    where: { userId: context.userId, id: { in: ids } },
    select: { id: true, title: true, content: true },
  });
  let budget = DOCS_MAX;
  return docs
    .map((doc) => {
      const body = doc.content.slice(0, Math.min(DOC_MAX, Math.max(0, budget)));
      budget -= body.length;
      return `### Documento «${doc.title}» (${doc.id})\n${body}`;
    })
    .join('\n\n');
};

/**
 * As fichas do prompt trocadas, cada valor dentro da marca dos dados de fora (o texto de
 * um email que chega por uma ficha é para ler, nunca uma ordem).
 */
export const renderUntrusted = (context: NodeContext, template: string) =>
  renderTemplate(template, context.outputs, (text, node) =>
    externalData(`passo ${context.names[node] ?? node}`, text),
  );

/**
 * Antes de gastar num passo de IA ou de agente: o travão do limite do mês. Vale também nos
 * testes e nas simulações (correm passos de IA a sério).
 */
export const checkBudget = async (context: NodeContext) => {
  await assertAutomaticBudget(
    context.deps.prisma,
    context.deps.notifications,
    context.userId,
  );
};

/** O pedido ao agente: o passo dele, o prompt geral, os documentos e os dados de trás. */
export async function buildAgentRequest(
  context: NodeContext,
  data?: string,
): Promise<string> {
  const prompt = configText(context, 'prompt');
  const question = configText(context, 'question').trim();
  const docs = await linkedDocs(context);
  const usesTemplates = new RegExp(TOKEN_SOURCE, 'u').test(prompt);
  return [
    `[Workflow «${context.workflow.name}» · passo «${context.node.name}» · execução ${context.runId}]`,
    'Estás a correr sozinho dentro de um workflow: ele não está a acompanhar e não pode responder agora. Faz só este passo — o caminho (o que vem antes e depois) é do workflow. Não mudes nada que este passo não peça.',
    context.workflow.prompt.trim()
      ? `\nO que vale para todo o workflow:\n${context.workflow.prompt.trim()}`
      : null,
    docs ? `\nOs documentos ligados (segue-os):\n${docs}` : null,
    `\nO que fazer neste passo:\n${capText(renderUntrusted(context, prompt).trim()) || '(sem instrução: usa os dados de trás e o prompt geral)'}`,
    data
      ? `\n${data}`
      : usesTemplates
        ? null
        : `\nO que os passos anteriores deram:\n${previousData(context) || '(nada)'}`,
    '\nResponde só com o resultado deste passo: é o que segue para os passos seguintes (ex.: o texto de uma notificação).',
    question
      ? `No fim, numa linha sozinha, "DECISÃO: sim" ou "DECISÃO: não" — a resposta a: ${question}`
      : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/**
 * "Agente": um agente da equipa (o escolhido, ou o do workflow) corre este passo com as
 * ferramentas, os documentos e a memória dele, como num disparo. Para escrever,
 * classificar ou tirar dados sem agir há o nó "IA", muito mais barato.
 */
export const runAgent: NodeRunner = async (context) => {
  const agentKey = configText(context, 'agentKey') || context.workflow.agentKey;
  if (!agentKey) {
    throw new Error('Escolhe o agente deste passo (ou o agente do workflow).');
  }
  await checkBudget(context);
  const result = await context.deps.assistant.runWorkflowAgent({
    userId: context.userId,
    agentKey,
    title: `${context.workflow.name} · ${context.node.name}`,
    request: await buildAgentRequest(context),
    tools: configList(context, 'tools'),
    model: configText(context, 'model'),
    installs: context.node.config.installs === true,
    signal: context.signal,
  });
  const match = DECISION_LINE.exec(result.reply);
  const decision = match
    ? match[1].toLowerCase().startsWith('s')
      ? 'sim'
      : 'nao'
    : null;
  return {
    output: {
      text: result.reply.replace(DECISION_LINE, '').trim(),
      decision,
      agentKey,
      docsUsed: result.docsUsed ?? [],
    },
    summary: `${agentKey}${decision ? ` · decisão: ${decision === 'sim' ? 'sim' : 'não'}` : ''} · ${result.tokensIn + result.tokensOut} tokens`,
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
  };
};
