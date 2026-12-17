import { externalData } from 'src/agent/helpers/externalData';
import { renderTemplate } from '../helpers/renderTemplate';
import { OTHER_PORT, entriesOf, NodeResult, asText } from '../workflow.types';
import {
  buildAgentRequest,
  capText,
  checkBudget,
  DECISION_LINE,
} from './runAgent';
import { NodeContext, NodeRunner, configText } from './nodeContext';

const TEXT_SYSTEM =
  'Fazes um passo de um workflow do MyHomeLab: recebes o pedido, os documentos e os dados dos passos anteriores, e respondes só com o resultado. Português europeu, direto. Não inventas o que os dados não dizem.';

const ask = async (context: NodeContext, request: string) => {
  await checkBudget(context);
  return context.deps.assistant.runWorkflowText({
    userId: context.userId,
    system: TEXT_SYSTEM,
    request,
    signal: context.signal,
  });
};

/** O que analisar (o campo "input"), com as fichas trocadas e dentro da marca dos dados de fora. */
const inputOf = (context: NodeContext) => {
  const input = capText(
    renderTemplate(configText(context, 'input'), context.outputs).trim(),
  );
  return input ? externalData('dados do workflow', input) : '';
};

const tokens = (result: { tokensIn: number; tokensOut: number }) => ({
  tokensIn: result.tokensIn,
  tokensOut: result.tokensOut,
});

/** Os campos do "Extrair": [{ name, description }]. */
const fieldsOf = (context: NodeContext) =>
  Array.isArray(context.node.config.fields)
    ? context.node.config.fields
        .map((entry) => {
          const item = (
            typeof entry === 'object' && entry !== null ? entry : {}
          ) as Record<string, unknown>;
          return {
            name: asText(item.name).trim(),
            description: asText(item.description).trim(),
          };
        })
        .filter((field) => field.name)
    : [];

async function runText(context: NodeContext): Promise<NodeResult> {
  const result = await ask(context, await buildAgentRequest(context));
  const match = DECISION_LINE.exec(result.reply);
  const decision = match
    ? match[1].toLowerCase().startsWith('s')
      ? 'sim'
      : 'nao'
    : null;
  return {
    output: { text: result.reply.replace(DECISION_LINE, '').trim(), decision },
    summary: `${decision ? `decisão: ${decision === 'sim' ? 'sim' : 'não'} · ` : ''}${result.tokensIn + result.tokensOut} tokens`,
    ...tokens(result),
  };
}

async function runClassify(context: NodeContext): Promise<NodeResult> {
  const categories = entriesOf(context.node.config, 'categories').filter(
    (entry) => entry.name,
  );
  if (!categories.length) throw new Error('Escreve as categorias.');
  const input = inputOf(context);
  const request = [
    await buildAgentRequest(
      context,
      input ? `O que classificar:\n${input}` : undefined,
    ),
    '',
    'Escolhe UMA categoria:',
    ...categories.map(
      (category) =>
        `- ${category.name}${category.description ? `: ${category.description}` : ''}`,
    ),
    `- ${OTHER_PORT}: nenhuma das anteriores`,
    'Responde só com o nome da categoria, numa linha, e mais nada.',
  ].join('\n');
  const result = await ask(context, request);
  const chosen = matchCategory(
    result.reply,
    categories.map((entry) => entry.name),
  );
  const entry = categories.find((item) => item.name === chosen);
  return {
    output: { category: entry?.name ?? OTHER_PORT },
    port: entry?.port ?? OTHER_PORT,
    summary: `${result.tokensIn + result.tokensOut} tokens`,
    ...tokens(result),
  };
}

/** Sem acentos nem maiúsculas, para comparar a resposta com os nomes. */
const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase();

/**
 * A categoria que a resposta escolheu: igual a um nome, ou o nome mais comprido que
 * aparece na primeira linha ("Categoria: Faturas" → "Faturas"). Nenhuma = "outro".
 */
function matchCategory(reply: string, names: string[]): string | null {
  const line = plain(reply.split('\n').find((item) => item.trim()) ?? '');
  const exact = names.find((name) => plain(name) === line);
  if (exact) return exact;
  const inside = names
    .filter((name) => plain(name) && line.includes(plain(name)))
    .sort((a, b) => b.length - a.length);
  return inside[0] ?? null;
}

async function runExtract(context: NodeContext): Promise<NodeResult> {
  const fields = fieldsOf(context);
  if (!fields.length) throw new Error('Escreve os campos a tirar.');
  const input = inputOf(context);
  const request = [
    await buildAgentRequest(
      context,
      input ? `De onde tirar:\n${input}` : undefined,
    ),
    '',
    'Tira estes campos (vazio se não estiver lá; nunca inventes):',
    ...fields.map(
      (field) =>
        `- ${field.name}${field.description ? `: ${field.description}` : ''}`,
    ),
    'Responde só com um objeto JSON com exatamente estas chaves, sem mais texto.',
  ].join('\n');
  const result = await ask(context, request);
  const json = /\{[\s\S]*\}/.exec(result.reply)?.[0] ?? '{}';
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error('A IA não devolveu um JSON que se lesse.');
  }
  const output: Record<string, unknown> = {};
  for (const field of fields) output[field.name] = data[field.name] ?? '';
  return {
    output: { ...output, data: output, text: JSON.stringify(output) },
    summary: `${fields.map((field) => `${field.name}: ${String(output[field.name]).slice(0, 30)}`).join(' · ')}`,
    ...tokens(result),
  };
}

/** "IA": o modelo rápido, sem ferramentas — escrever, classificar ou tirar dados. */
export const runAi: NodeRunner = async (context) => {
  switch (configText(context, 'task')) {
    case 'classify':
      return runClassify(context);
    case 'extract':
      return runExtract(context);
    default:
      return runText(context);
  }
};
