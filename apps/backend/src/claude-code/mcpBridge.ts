import { randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import type { AgentTool } from 'src/assistant/claude-agent.client';
import { clip, pagingHint } from './clipToolResult';

/** O nome do servidor MCP do MyHomeLab: as ferramentas chegam como mcp__myhomelab__<nome>. */
export const BRIDGE_SERVER = 'myhomelab';
export const BRIDGE_PREFIX = `mcp__${BRIDGE_SERVER}__`;

interface Bridge {
  token: string;
  tools: AgentTool[];
}

const bridges = new Map<string, Bridge>();

/** Onde o backend ouve, visto de dentro da própria máquina. */
const bridgeBase = () => `http://127.0.0.1:${process.env.PORT ?? 3000}`;

/**
 * Abre a ponte de uma corrida: um endereço com um token aleatório só dela, que
 * serve as ferramentas deste agente (já com as permissões aplicadas) e mais
 * nenhuma. Fecha-se no fim da corrida.
 */
export function openBridge(tools: AgentTool[], ttlMs?: number) {
  const id = randomUUID();
  const token = randomBytes(32).toString('hex');
  bridges.set(id, { token, tools });
  // Uma ponte de longa duração (o terminal) fecha-se sozinha no fim do prazo.
  if (ttlMs) setTimeout(() => bridges.delete(id), ttlMs).unref();
  return {
    server: {
      type: 'http',
      url: `${bridgeBase()}/internal/mcp/${id}`,
      headers: { Authorization: `Bearer ${token}` },
    },
    close: () => bridges.delete(id),
  };
}

const sameToken = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: {
    protocolVersion?: string;
    name?: string;
    arguments?: Record<string, unknown>;
  };
}

const reply = (id: RpcRequest['id'], result: unknown) => ({
  jsonrpc: '2.0',
  id,
  result,
});

const failure = (id: RpcRequest['id'], code: number, message: string) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});

async function answer(bridge: Bridge, request: RpcRequest) {
  const { id, method, params } = request;
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: BRIDGE_SERVER, version: '1.0.0' },
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') {
    return reply(id, {
      tools: bridge.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    });
  }
  if (method === 'tools/call') {
    const tool = bridge.tools.find((entry) => entry.name === params?.name);
    if (!tool) {
      return reply(id, {
        content: [
          { type: 'text', text: `Ferramenta desconhecida: ${params?.name}` },
        ],
        isError: true,
      });
    }
    // Uma ferramenta que rebenta é um facto (serviço em baixo, credenciais más):
    // volta ao modelo como resultado, para ele explicar o que se passou.
    try {
      const text = clip(
        await tool.handler(params?.arguments ?? {}),
        pagingHint(tool.name, tool.inputSchema),
      );
      return reply(id, { content: [{ type: 'text', text }] });
    } catch (error) {
      return reply(id, {
        content: [
          {
            type: 'text',
            text: `A ferramenta ${tool.name} falhou: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      });
    }
  }
  return failure(id, -32601, `Método desconhecido: ${method}`);
}

/**
 * Um pedido MCP (Streamable HTTP, respostas em JSON) para a ponte `id`. Devolve
 * o estado HTTP e o corpo; null no corpo = só notificações (202).
 */
export async function handleBridge(
  id: string,
  authorization: string | undefined,
  body: unknown,
): Promise<{ status: number; body: unknown }> {
  const bridge = bridges.get(id);
  const token = authorization?.replace(/^Bearer\s+/i, '') ?? '';
  if (!bridge || !sameToken(token, bridge.token)) {
    return { status: 401, body: { error: 'Ponte desconhecida ou fechada.' } };
  }
  const requests = (Array.isArray(body) ? body : [body]) as RpcRequest[];
  const answers = await Promise.all(
    requests
      .filter(
        (request) => request && request.id !== undefined && request.id !== null,
      )
      .map((request) => answer(bridge, request)),
  );
  if (!answers.length) return { status: 202, body: null };
  return { status: 200, body: Array.isArray(body) ? answers : answers[0] };
}

/** Até aqui uma resposta vai em JSON; depois disto, em stream (SSE) com sinais de vida. */
export const QUICK_REPLY_MS = 20_000;
export const KEEPALIVE_MS = 30_000;

/** O que a resposta HTTP precisa de saber fazer (o Response do Express serve). */
export interface BridgeResponse {
  status(code: number): BridgeResponse;
  json(body: unknown): unknown;
  end(): unknown;
  writeHead(code: number, headers: Record<string, string>): unknown;
  write(chunk: string): unknown;
  readonly writableEnded?: boolean;
  readonly destroyed?: boolean;
  once?(event: 'close', listener: () => void): unknown;
}

/**
 * Responde a um pedido da ponte. O cliente MCP do Claude Code (fetch) desiste ao fim
 * de 5 minutos sem cabeçalhos: uma delegação, um vzdump ou um update_run passavam
 * disso, a ferramenta "falhava" no modelo e o trabalho continuava às escondidas, sem
 * relatório. Assim, o que demora mais de 20 s passa a stream: os cabeçalhos saem
 * logo, vai um comentário SSE a cada 30 s e no fim a resposta, como evento.
 */
export async function sendBridgeReply(
  res: BridgeResponse,
  pending: Promise<{ status: number; body: unknown }>,
  acceptsStream: boolean,
  quickMs = QUICK_REPLY_MS,
  keepaliveMs = KEEPALIVE_MS,
): Promise<void> {
  // O Claude Code pode fechar a ligação antes da resposta: não se escreve num socket fechado.
  const closed = () => Boolean(res.writableEnded || res.destroyed);
  const reply = (result: { status: number; body: unknown }) => {
    if (closed()) return;
    if (result.body === null) res.status(result.status).end();
    else res.status(result.status).json(result.body);
  };
  if (!acceptsStream) return reply(await pending);
  let timer: NodeJS.Timeout | undefined;
  const quick = await Promise.race([
    pending,
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), quickMs);
    }),
  ]);
  clearTimeout(timer);
  if (quick) return reply(quick);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(': a trabalhar\n\n');
  const keepalive = setInterval(() => {
    if (!closed()) res.write(': a trabalhar\n\n');
  }, keepaliveMs);
  res.once?.('close', () => clearInterval(keepalive));
  try {
    const { body } = await pending;
    for (const message of Array.isArray(body) ? body : [body]) {
      if (closed()) break;
      res.write(`event: message\ndata: ${JSON.stringify(message)}\n\n`);
    }
  } finally {
    clearInterval(keepalive);
    if (!closed()) res.end();
  }
}
