import type { MessageParam, Tool } from '@anthropic-ai/sdk/resources/messages';
import {
  AGENT_MODEL,
  AiClient,
  SUBAGENT_MODEL,
  conversationPrompt,
  filesOf,
} from 'src/ai-credential/ai-client';
import type { ModelUsage } from 'src/ai-credential/ai-usage.service';
import {
  ClaudeCodeError,
  ClaudeCodeUsage,
  runClaudeCode,
} from 'src/claude-code/claudeCode.runner';
import type { LiveEvent } from 'src/claude-code/liveEvents';
import type { LiveInput } from 'src/claude-code/liveInput';
import { TurnOptions, inTurn } from 'src/claude-code/claudeCodeQueue';
import {
  BRIDGE_PREFIX,
  BRIDGE_SERVER,
  openBridge,
} from 'src/claude-code/mcpBridge';
import { runApiAgent } from './apiAgent';

/**
 * Opus para quem decide e escreve (o Jarvis e os agentes "principais"); Sonnet
 * para quem executa. Os nomes reais são os escolhidos em Definições → IA.
 */
export { AGENT_MODEL, SUBAGENT_MODEL };

/** Quanto o modelo pensa antes de responder. Menos esforço, menos uso. */
export type AgentEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Tool.InputSchema;
  handler: (input: any) => Promise<string>;
}

export interface RunAgentResult {
  replyText: string;
  messages: MessageParam[];
}

export interface RunAgentOptions {
  /**
   * Chamado quando o modelo decide usar uma ferramenta. É daqui que sai a linha
   * de estado que alimenta a constelação do Jarvis e o registo de atividade.
   */
  onToolUse?: (toolName: string, input: unknown) => void;

  /** Por omissão, o modelo do agente principal. */
  model?: string;

  /** Por omissão 'medium' — chega para encaminhar e escrever. */
  effort?: AgentEffort;

  /** Os tokens de cada resposta do modelo (para o registo de uso). */
  onUsage?: (usage: ModelUsage) => void;

  /**
   * Outros servidores MCP desta corrida, ligados diretamente (ex.: o do TREK),
   * com as ferramentas que podem correr sem perguntar ("mcp__trek__*").
   */
  mcpServers?: Record<string, unknown>;
  allowedTools?: string[];

  /**
   * No Claude Code, espera pela vez na fila do utilizador (claudeCodeQueue). Só o
   * trabalho de topo: um subagente de um trabalho no Claude Code corre na vez do chefe.
   */
  queued?: boolean;

  /** A prioridade, o nome e o tempo máximo de espera na fila (o chat passa à frente). */
  turn?: Omit<TurnOptions, 'signal'>;

  /** O "Parar" ou o chefe que acabou: sai da fila ou mata o processo. */
  signal?: AbortSignal;

  /** Quanto pode durar a corrida (os subagentes mais fundos têm menos). */
  timeoutMs?: number;

  /** A sessão contínua do chat (o Claude Code lembra-se das mensagens anteriores). */
  session?: { id: string; resume: boolean; cwd: string };
  /** O que vai acontecendo, ao vivo (os nomes das ferramentas já sem o prefixo da ponte). */
  onLive?: (event: LiveEvent) => void;
  /** As mensagens dele a meio, pelo stdin do Claude Code. */
  input?: LiveInput;

  /** Na API: depois das ferramentas de uma volta, se a corrida acaba ali (o modo Misto). */
  stopAfterTools?: () => boolean;
}

/**
 * Corre um agente no Claude Code (`claude -p`, com a subscrição): o prompt do
 * agente, a conversa e as ferramentas dele, servidas pela ponte MCP do
 * MyHomeLab (só estas, com as permissões já aplicadas). O ciclo das ferramentas
 * é o do Claude Code; aqui só se liga, se acompanha e se regista. Com a API da
 * Anthropic, o ciclo é o do `runApiAgent` (mesmo prompt e ferramentas).
 */
export async function runAgent(
  client: AiClient,
  systemPrompt: string,
  tools: AgentTool[],
  messages: MessageParam[],
  options: RunAgentOptions = {},
): Promise<RunAgentResult> {
  if (client.provider === 'CLAUDE_API') {
    return runApiAgent(client, systemPrompt, tools, messages, options);
  }
  if (options.queued && client.turn) {
    const { key, max } = client.turn;
    return inTurn(
      key,
      max,
      () =>
        runAgent(client, systemPrompt, tools, messages, {
          ...options,
          queued: false,
        }),
      { ...options.turn, signal: options.signal },
    );
  }
  // Depois do "Parar", nenhuma ferramenta começa: o Claude Code ainda pode pedir uma
  // antes de o processo morrer, e uma escrita nessa janela já não era o que ele queria.
  const bridge = openBridge(
    tools.map((tool) => ({
      ...tool,
      handler: (input: unknown) =>
        options.signal?.aborted
          ? Promise.resolve('Parado a pedido dele: a ferramenta não correu.')
          : tool.handler(input),
    })),
  );
  const report = (usage: ClaudeCodeUsage[]) => {
    for (const entry of usage) {
      options.onUsage?.({
        input: entry.fresh + entry.cacheRead + entry.cacheWrite,
        output: entry.output,
        model: entry.model,
        fresh: entry.fresh,
        cacheRead: entry.cacheRead,
        cacheWrite: entry.cacheWrite,
      });
    }
  };
  try {
    const result = await runClaudeCode({
      systemPrompt,
      prompt: conversationPrompt(messages),
      // Os PDF e as imagens que ele mandou no chat: ficam numa pasta que o modelo lê.
      files: filesOf(messages),
      model: client.pick(options.model ?? AGENT_MODEL),
      effort: options.effort ?? 'medium',
      mcpServers: {
        ...(tools.length ? { [BRIDGE_SERVER]: bridge.server } : {}),
        ...options.mcpServers,
      },
      allowedTools: [
        ...(tools.length ? [`${BRIDGE_PREFIX}*`] : []),
        ...(options.allowedTools ?? []),
      ],
      token: client.token,
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      session: options.session,
      input: options.input,
      onLive: options.onLive
        ? (event) =>
            options.onLive!(
              event.type === 'tool' && event.name.startsWith(BRIDGE_PREFIX)
                ? { ...event, name: event.name.slice(BRIDGE_PREFIX.length) }
                : event,
            )
        : undefined,
      onToolUse: (name, input) =>
        options.onToolUse?.(
          name.startsWith(BRIDGE_PREFIX)
            ? name.slice(BRIDGE_PREFIX.length)
            : name,
          input,
        ),
    }).catch((error: unknown) => {
      // Parado, tempo esgotado ou falha: os tokens já gastos contam para o limite.
      if (error instanceof ClaudeCodeError) report(error.usage);
      throw error;
    });
    report(result.usage);
    return {
      replyText: result.text,
      messages: [...messages, { role: 'assistant', content: result.text }],
    };
  } finally {
    bridge.close();
  }
}
