/**
 * As mensagens dele a meio de uma resposta, entregues ao Claude Code pelo stdin (o
 * `--input-format stream-json`): o Claude Code lê-as entre dois passos, como quando se
 * escreve no terminal com ele a trabalhar. Só aceita enquanto o processo as pode ler;
 * fechado, `send` devolve false e quem chama trata-a de outra maneira.
 */
export class LiveInput {
  private writer: ((text: string) => boolean) | null = null;

  open(writer: (text: string) => boolean): void {
    this.writer = writer;
  }

  close(): void {
    this.writer = null;
  }

  get isOpen(): boolean {
    return this.writer !== null;
  }

  send(text: string): boolean {
    return this.writer ? this.writer(text) : false;
  }
}

/** Uma linha do stdin em stream-json: uma mensagem dele. */
export const userLine = (text: string) =>
  `${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`;
