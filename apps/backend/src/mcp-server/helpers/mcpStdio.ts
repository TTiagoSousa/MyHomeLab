import { spawn } from 'child_process';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import {
  McpToolInfo,
  PROTOCOL_VERSION,
  RawTool,
  toolInfoOf,
} from './mcpRemote';
import { stdioEnv } from './stdioEnv';

/** O primeiro arranque pode ter de descarregar o pacote (npx, uvx). */
const TIMEOUT_MS = 90_000;
const STDERR_MAX = 600;

interface RpcMessage {
  id?: number;
  result?: unknown;
  error?: { message?: string };
}

/**
 * Lê as ferramentas de um MCP local: arranca o programa, fala com ele pelo stdin e
 * stdout (uma mensagem JSON-RPC por linha: initialize → initialized → tools/list) e
 * fecha-o. Só corre enquanto testa; nos pedidos é o Claude Code que o arranca.
 */
export function probeStdioMcp(
  command: string,
  args: string[],
  env: Record<string, string>,
): Promise<McpToolInfo[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: stdioEnv(env),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    const pending = new Map<number, (message: RpcMessage) => void>();
    let buffer = '';
    let stderr = '';
    let settled = false;

    const finish = (error: string | null, tools?: McpToolInfo[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      if (error)
        reject(
          new AppIntegrationError(
            'APP_UNREACHABLE',
            `Não foi possível falar com o MCP: ${error}${stderr.trim() ? ` (${stderr.trim().slice(-STDERR_MAX)})` : ''}`,
          ),
        );
      else resolve(tools ?? []);
    };
    const timer = setTimeout(
      () => finish(`não respondeu em ${TIMEOUT_MS / 1000} s`),
      TIMEOUT_MS,
    );

    const send = (
      method: string,
      params: Record<string, unknown>,
      id?: number,
    ) =>
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', ...(id ? { id } : {}), method, params })}\n`,
      );
    const call = (
      id: number,
      method: string,
      params: Record<string, unknown>,
    ) =>
      new Promise<unknown>((done, fail) => {
        pending.set(id, (message) =>
          message.error
            ? fail(new Error(message.error.message ?? 'erro do servidor'))
            : done(message.result),
        );
        send(method, params, id);
      });

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith('{')) continue;
        try {
          const message = JSON.parse(line) as RpcMessage;
          if (message.id !== undefined) pending.get(message.id)?.(message);
        } catch {
          // Uma linha que não é JSON-RPC (registo do programa): ignora-se.
        }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_MAX * 2);
    });
    child.on('error', (error) => finish(error.message));
    child.on('exit', (code) => finish(`o programa terminou (código ${code})`));

    void (async () => {
      try {
        await call(1, 'initialize', {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'MyHomeLab', version: '1' },
        });
        send('notifications/initialized', {});
        const result = (await call(2, 'tools/list', {})) as {
          tools?: RawTool[];
        };
        finish(null, (result.tools ?? []).map(toolInfoOf));
      } catch (error) {
        finish(error instanceof Error ? error.message : String(error));
      }
    })();
  });
}
