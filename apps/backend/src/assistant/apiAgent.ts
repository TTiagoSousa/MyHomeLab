import Anthropic from '@anthropic-ai/sdk';
import type {
  Message,
  MessageParam,
  Tool,
  ToolResultBlockParam,
  ToolUseBlock,
} from '@anthropic-ai/sdk/resources/messages';
import { AGENT_MODEL, AiClient } from 'src/ai-credential/ai-client';
import { apiMessages } from 'src/ai-credential/claudeApiClient';
import { clip } from 'src/claude-code/clipToolResult';
import type {
  AgentTool,
  RunAgentOptions,
  RunAgentResult,
} from './claude-agent.client';

/** Quantas voltas de ferramentas um agente dá antes de ter de responder. */
const MAX_TURNS = 40;
/** Os pedidos dos agentes vão em stream: com este máximo, sem stream o SDK recusa-os. */
const MAX_TOKENS = 64000;
const JSON_RETRIES = 2;

const textOf = (message: Message) =>
  message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Corre um agente pela API da Anthropic: o mesmo prompt, a mesma conversa e as mesmas
 * ferramentas (já com as permissões aplicadas) que no Claude Code, mas o ciclo das
 * ferramentas é este. O prompt, as ferramentas e a conversa vão em cache, que se repetem a
 * cada volta. Os MCP ligados diretamente não existem aqui (a API não chega à rede de
 * casa): no modo Misto o agente passa o pedido ao Claude Code (options.stopAfterTools).
 */
export async function runApiAgent(
  client: AiClient,
  systemPrompt: string,
  tools: AgentTool[],
  messages: MessageParam[],
  options: RunAgentOptions = {},
): Promise<RunAgentResult> {
  const anthropic = client.anthropic;
  if (!anthropic) throw new Error('A API da Anthropic não está configurada.');

  const signal = options.timeoutMs
    ? AbortSignal.any([
        ...(options.signal ? [options.signal] : []),
        AbortSignal.timeout(options.timeoutMs),
      ])
    : options.signal;
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const apiTools: Tool[] = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }));
  const conversation: MessageParam[] = apiMessages(messages);
  const replies: string[] = [];
  let jsonRetries = 0;

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    if (signal?.aborted) break;
    let message: Message;
    try {
      const stream = anthropic.messages.stream(
        {
          model: client.pick(options.model ?? AGENT_MODEL),
          max_tokens: MAX_TOKENS,
          thinking: { type: 'adaptive' },
          // Dois pontos de cache (de 4): o automático, no fim da conversa (anda com ela a
          // cada volta, e o histórico e os resultados das ferramentas leem-se da cache), e o
          // do system, que serve outras conversas com as mesmas instruções.
          cache_control: { type: 'ephemeral' },
          system: [
            {
              type: 'text',
              text: systemPrompt,
              cache_control: { type: 'ephemeral' },
            },
          ],
          output_config: { effort: options.effort ?? 'medium' },
          ...(apiTools.length ? { tools: apiTools } : {}),
          messages: conversation,
        },
        { signal },
      );
      if (options.onLive) {
        const live = options.onLive;
        stream.on('streamEvent', (event) => {
          if (
            event.type === 'content_block_start' &&
            event.content_block.type === 'text'
          ) {
            live({ type: 'text_start' });
          } else if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
          ) {
            live({ type: 'text', delta: event.delta.text });
          }
        });
      }
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (error) {
      // Parado ou tempo esgotado: fica o que já respondeu. Só se repete uma ferramenta
      // que veio com JSON partido; os erros da API sobem.
      if (signal?.aborted) break;
      if (error instanceof Anthropic.APIError || jsonRetries >= JSON_RETRIES) {
        throw error;
      }
      jsonRetries += 1;
      continue;
    }

    const usage = message.usage;
    options.onUsage?.({
      input:
        usage.input_tokens +
        (usage.cache_read_input_tokens ?? 0) +
        (usage.cache_creation_input_tokens ?? 0),
      output: usage.output_tokens,
      model: message.model,
      fresh: usage.input_tokens,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
    });

    const text = textOf(message);
    if (text) replies.push(text);
    conversation.push({ role: 'assistant', content: message.content });

    if (message.stop_reason === 'pause_turn') continue;
    const calls = message.content.filter(
      (block): block is ToolUseBlock => block.type === 'tool_use',
    );
    // Uma recusa ou um corte em max_tokens podem deixar uma ferramenta a meio: não corre.
    if (
      !calls.length ||
      message.stop_reason === 'refusal' ||
      message.stop_reason === 'max_tokens'
    ) {
      break;
    }

    const results: ToolResultBlockParam[] = [];
    for (const call of calls) {
      const tool = byName.get(call.name);
      options.onToolUse?.(call.name, call.input);
      options.onLive?.({
        type: 'tool',
        id: call.id,
        name: call.name,
        input: call.input,
      });
      let output: string;
      let isError = false;
      if (!tool) {
        output = `A ferramenta ${call.name} não existe para este agente.`;
        isError = true;
      } else if (signal?.aborted) {
        output = 'Parado a pedido dele: a ferramenta não correu.';
      } else {
        try {
          output = clip(await tool.handler(call.input));
        } catch (error) {
          output = errorText(error);
          isError = true;
        }
      }
      options.onLive?.({ type: 'tool_result', id: call.id, output, isError });
      results.push({
        type: 'tool_result',
        tool_use_id: call.id,
        content: output,
        ...(isError ? { is_error: true } : {}),
      });
    }
    conversation.push({ role: 'user', content: results });
    if (options.stopAfterTools?.()) break;
  }

  // Como no Claude Code, parar ou passar do tempo é uma falha (quem chamou decide o que diz).
  if (signal?.aborted) {
    throw new Error(
      options.signal?.aborted
        ? 'Parado a pedido dele.'
        : 'O agente passou do tempo máximo desta corrida.',
    );
  }
  const replyText = replies.at(-1) ?? '';
  return {
    replyText,
    messages: [...messages, { role: 'assistant', content: replyText }],
  };
}
