import { Client, utils } from 'ssh2';
import { sshHostKeyFingerprint } from './sshHostKeyFingerprint';

export interface SshTarget {
  host: string;
  port: number;
  username: string;
  privateKey: string;
  /**
   * Recebe a impressão digital da chave do servidor e devolve `null` para
   * aceitar, ou a mensagem com que a ligação é recusada.
   */
  verifyHostKey?: (fingerprint: string) => Promise<string | null>;
}

export interface SshResult {
  exitCode: number | null;
  output: string;
}

export interface SshExecOptions {
  timeoutMs?: number;
  /** O que se escreve no stdin do comando (ex.: um script para `bash -s`). */
  input?: string;
  maxOutput?: number;
  /** O "Parar" de quem pediu: mata o comando no servidor e fecha a ligação. */
  signal?: AbortSignal;
}

const MAX_OUTPUT = 30_000;

/** Um par de chaves ed25519 novo, no formato do OpenSSH (a pública vai para o authorized_keys). */
export function generateSshKeys(comment: string) {
  const keys = utils.generateKeyPairSync('ed25519', { comment });
  return { privateKey: keys.private, publicKey: keys.public.trim() };
}

/** Saídas grandes ficam com o princípio e o fim, que é onde costumam estar os erros. */
function trimOutput(text: string, max: number, alreadyCut = 0): string {
  if (text.length <= max && !alreadyCut) return text;
  const half = Math.floor(Math.min(max, text.length) / 2);
  const cut = alreadyCut + text.length - 2 * half;
  return `${text.slice(0, half)}\n… (${cut} caracteres cortados) …\n${text.slice(-half)}`;
}

/**
 * Corre um comando por SSH e devolve o código de saída e o stdout+stderr juntos.
 * Ao fim do tempo, a ligação fecha e o comando conta como falhado. A chave do
 * servidor passa pelo `target.verifyHostKey` antes de se enviar a nossa: um
 * impostor na rede nunca chega a ver a autenticação.
 */
export function sshExec(
  target: SshTarget,
  command: string,
  options: SshExecOptions = {},
): Promise<SshResult> {
  const timeoutMs = options.timeoutMs ?? 120_000;
  const max = options.maxOutput ?? MAX_OUTPUT;
  // A saída vai-se juntando, mas nunca passa de umas vezes o máximo: um comando muito
  // falador enchia a memória até acabar. Fica o princípio e o fim (como no trimOutput).
  let cut = 0;
  const keep = (text: string) => {
    if (text.length <= 4 * max) return text;
    const head = text.slice(0, max);
    const tail = text.slice(-max);
    cut += text.length - head.length - tail.length;
    return head + tail;
  };
  const trim = (text: string) => trimOutput(text, max, cut);

  return new Promise((resolve, reject) => {
    const client = new Client();
    let output = '';
    let settled = false;
    let hostKeyRefusal: string | null = null;

    const finish = (error: Error | null, result?: SshResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', stop);
      client.end();
      if (error) reject(error);
      else resolve(result!);
    };

    let channel: { signal: (name: string) => void } | null = null;
    const timer = setTimeout(() => {
      // Tenta parar o comando no servidor antes de fechar (nem todos os sshd aceitam).
      try {
        channel?.signal('KILL');
      } catch {
        // sem suporte: a ligação fecha na mesma
      }
      finish(null, {
        exitCode: null,
        output: trim(
          `${output}\n(O comando passou de ${Math.round(timeoutMs / 1000)} s e a ligação foi fechada.)`,
        ),
      });
    }, timeoutMs);

    const stop = () => {
      try {
        channel?.signal('KILL');
      } catch {
        // sem suporte: a ligação fecha na mesma
      }
      finish(null, {
        exitCode: null,
        output: trim(`${output}\n(Parado a pedido: a ligação foi fechada.)`),
      });
    };
    if (options.signal?.aborted) {
      stop();
      return;
    }
    options.signal?.addEventListener('abort', stop, { once: true });

    client
      .on('ready', () => {
        client.exec(command, (error, stream) => {
          if (error) return finish(error);
          channel = stream;
          stream
            .on('close', (code: number | null) =>
              finish(null, { exitCode: code ?? null, output: trim(output) }),
            )
            .on('data', (chunk: Buffer) => {
              output = keep(output + chunk.toString('utf8'));
            });
          stream.stderr.on('data', (chunk: Buffer) => {
            output = keep(output + chunk.toString('utf8'));
          });
          if (options.input !== undefined) stream.end(options.input);
        });
      })
      .on('error', (error) =>
        finish(
          new Error(
            hostKeyRefusal ??
              `Não foi possível entrar por SSH em ${target.username}@${target.host}:${target.port}: ${error.message}`,
          ),
        ),
      )
      .connect({
        host: target.host,
        port: target.port,
        username: target.username,
        privateKey: target.privateKey,
        readyTimeout: 15_000,
        hostVerifier: (key: Buffer, verify: (valid: boolean) => void) => {
          const check = target.verifyHostKey;
          if (!check) return verify(true);
          check(sshHostKeyFingerprint(key))
            .then((refusal) => {
              hostKeyRefusal = refusal;
              verify(refusal === null);
            })
            .catch((error: unknown) => {
              hostKeyRefusal = `Não foi possível verificar a chave SSH do servidor: ${
                error instanceof Error ? error.message : String(error)
              }`;
              verify(false);
            });
        },
      });
  });
}
