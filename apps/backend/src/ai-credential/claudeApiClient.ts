import { randomUUID } from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import type {
  ContentBlock,
  Message,
  MessageCreateParamsNonStreaming,
  MessageParam,
} from '@anthropic-ai/sdk/resources/messages';
import {
  AGENT_MODEL,
  AiClient,
  AiModels,
  AiRequest,
  SUBAGENT_MODEL,
  StructuredOutputMissingError,
} from './ai-client';

// A IA pela API da Anthropic, com a chave do utilizador (paga ao uso). Tem a mesma forma do
// cliente do Claude Code: `messages.create` para os pedidos de uma vez só, e o `runApiAgent`
// (assistant/apiAgent.ts) faz o ciclo das ferramentas dos agentes.

/** Os pedidos de uma vez só que não dizem o esforço vão com pouco, como no Claude Code. */
const DEFAULT_EFFORT = 'low';
/** Os pedidos de uma vez só vão em stream: com este máximo, sem stream o SDK recusa-os. */
const MAX_TOKENS = 32000;

// As saídas estruturadas não aceitam limites de tamanho nem de valor: tiram-se (o resto do
// esquema fica) e fecham-se os objetos, como elas pedem.
const UNSUPPORTED_KEYWORDS = new Set([
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minItems',
  'maxItems',
  'uniqueItems',
  'pattern',
  'format',
  'default',
]);

export function structuredSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(structuredSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (UNSUPPORTED_KEYWORDS.has(key)) continue;
    result[key] =
      key === 'properties' && value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).map(
              ([name, item]) => [name, structuredSchema(item)],
            ),
          )
        : structuredSchema(value);
  }
  if (result.type === 'object') result.additionalProperties = false;
  return result;
}

const textOf = (message: Message) =>
  message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();

/**
 * A API só aceita user e assistant nas mensagens: uma nota com papel "system" (o estado
 * da volta, que o assistant.service põe no fim) passa a texto marcado, junto da mensagem
 * dele quando a anterior é dele. No Claude Code a mesma nota vira "[Nota do sistema]".
 * A conversa começa sempre por uma mensagem dele.
 */
export function apiMessages(messages: MessageParam[]): MessageParam[] {
  const result: MessageParam[] = [];
  for (const message of messages) {
    if ((message.role as string) !== 'system') {
      result.push(message);
      continue;
    }
    const note = {
      type: 'text' as const,
      text: `[Nota do MyHomeLab]\n${typeof message.content === 'string' ? message.content : message.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n')}`,
    };
    const previous = result.at(-1);
    if (previous?.role === 'user') {
      const blocks =
        typeof previous.content === 'string'
          ? [{ type: 'text' as const, text: previous.content }]
          : previous.content;
      result[result.length - 1] = { role: 'user', content: [...blocks, note] };
    } else {
      result.push({ role: 'user', content: [note] });
    }
  }
  if (result[0]?.role === 'assistant') {
    result.unshift({ role: 'user', content: '(início da conversa)' });
  }
  return result;
}

export function createApiClient(apiKey: string, models: AiModels): AiClient {
  const anthropic = new Anthropic({ apiKey, maxRetries: 3 });
  const pick = (model: string) =>
    model === AGENT_MODEL
      ? models.main
      : model === SUBAGENT_MODEL
        ? models.agent
        : model;

  const send = (
    params: Omit<MessageCreateParamsNonStreaming, 'max_tokens'>,
    signal?: AbortSignal,
  ) =>
    anthropic.messages
      .stream(
        {
          ...params,
          max_tokens: MAX_TOKENS,
          output_config: {
            ...params.output_config,
            effort: params.output_config?.effort ?? DEFAULT_EFFORT,
          },
        },
        { signal },
      )
      .finalMessage();

  const asToolUse = (message: Message, name: string, input: unknown) =>
    ({
      ...message,
      content: [
        {
          type: 'tool_use',
          id: `toolu_${randomUUID()}`,
          name,
          input,
        } as ContentBlock,
      ],
      stop_reason: 'tool_use',
    }) as Message;

  return {
    provider: 'CLAUDE_API',
    token: null,
    anthropic,
    models,
    pick,
    messages: {
      /**
       * Uma resposta em JSON (`structured`) vem das saídas estruturadas, na forma de um
       * tool_use com esse nome, como no Claude Code. Se o esquema não servir às saídas
       * estruturadas, vai uma ferramenta com esse esquema e a instrução de a usar.
       */
      async create(params: AiRequest) {
        const base = {
          model: pick(params.model),
          system: params.system,
          messages: apiMessages(params.messages),
          output_config: params.output_config,
        };
        const structured = params.structured;
        if (!structured) return send(base, params.signal);
        try {
          const message = await send(
            {
              ...base,
              output_config: {
                ...base.output_config,
                format: {
                  type: 'json_schema',
                  schema: structuredSchema(structured.schema) as Record<
                    string,
                    unknown
                  >,
                },
              },
            },
            params.signal,
          );
          return asToolUse(
            message,
            structured.name,
            JSON.parse(textOf(message)) as unknown,
          );
        } catch (error) {
          if (
            !(error instanceof Anthropic.BadRequestError) &&
            !(error instanceof SyntaxError)
          ) {
            throw error;
          }
        }
        const message = await send(
          {
            ...base,
            system:
              `${typeof base.system === 'string' || !base.system ? (base.system ?? '') : base.system.map((block) => block.text).join('\n\n')}\n\nResponde só com uma chamada à ferramenta ${structured.name}.`.trim(),
            tools: [
              {
                name: structured.name,
                description: 'A resposta, na forma pedida.',
                input_schema: structured.schema as {
                  type: 'object';
                  [key: string]: unknown;
                },
              },
            ],
            tool_choice: { type: 'auto' },
          },
          params.signal,
        );
        const call = message.content.find(
          (block) =>
            block.type === 'tool_use' && block.name === structured.name,
        );
        if (!call || call.type !== 'tool_use') {
          throw new StructuredOutputMissingError(structured.name);
        }
        return asToolUse(message, structured.name, call.input);
      },
    },
  };
}

/** Um pedido mínimo para ver se a chave funciona (Haiku, pouco esforço). */
export async function testApiKey(apiKey: string): Promise<void> {
  const anthropic = new Anthropic({ apiKey, maxRetries: 1 });
  await anthropic.messages.create({
    model: 'claude-haiku-5-5',
    max_tokens: 16,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: 'Responde só "ok".' }],
  });
}
