import type { LiveEvent } from 'src/claude-code/liveEvents';
import { toolAction } from 'src/agent/tool-catalog';

export type ChatStepStatus = 'running' | 'done' | 'error' | 'waiting';

/**
 * Um passo de uma resposta, como no Claude Code: um pedaço de texto do Jarvis ou uma
 * ferramenta (com o pedido, o resultado e, quando pede o sim dele, o cartão).
 */
export interface ChatStep {
  id: string;
  kind: 'text' | 'tool';
  /** Quem: o Jarvis (profundidade 0) ou um subagente. */
  agent: string;
  depth: number;
  text?: string;
  tool?: string;
  /** O que a ferramenta faz, em palavras ("a correr um comando no servidor"). */
  label?: string;
  /** O pedido numa linha (o comando, o SQL, a pesquisa…). */
  input?: string;
  output?: string;
  status?: ChatStepStatus;
  /** O cartão à espera do sim dele, no sítio da ferramenta. */
  approvalId?: string;
  at: string;
}

interface LiveStep extends ChatStep {
  rev: number;
}

/** O resultado que a página vê enquanto corre e o que fica gravado com a resposta. */
const LIVE_OUTPUT_MAX = 6000;
const SAVED_OUTPUT_MAX = 2000;
const MAX_STEPS = 400;

/** Os campos que dizem o que uma ferramenta vai fazer, por ordem de interesse. */
const INPUT_FIELDS = [
  'command',
  'sql',
  'query',
  'request',
  'id',
  'name',
  'title',
  'to',
  'subject',
  'path',
  'domain',
  'vmid',
];

/** O pedido de uma ferramenta numa linha. */
export function inputLine(input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const fields = input as Record<string, unknown>;
  const shown = INPUT_FIELDS.map((key) => fields[key])
    .filter(
      (value) =>
        (typeof value === 'string' && value.trim()) ||
        typeof value === 'number',
    )
    .map(String);
  if (!shown.length && !Object.keys(fields).length) return '';
  const line = shown.length ? shown.join(' · ') : JSON.stringify(input);
  return line.length > 400 ? `${line.slice(0, 400)}…` : line;
}

/**
 * Os passos da volta que corre, na memória: a página pergunta pelos que mudaram desde a
 * última vez (`since`) e, no fim de cada resposta, os dela ficam gravados com a mensagem.
 */
export class LiveTranscript {
  private steps: LiveStep[] = [];
  private rev = 0;
  private seq = 0;
  private readonly openText = new Map<string, LiveStep>();
  private readonly byToolId = new Map<string, LiveStep>();
  private savedUpTo = 0;

  /** O Jarvis leu uma mensagem dele escrita a meio (o eco do Claude Code). */
  onHeard?: (text: string) => void;

  /** O que um agente vai fazendo entra aqui (o Jarvis com texto; os subagentes só ferramentas). */
  sink(agent: string, depth: number): (event: LiveEvent) => void {
    return (event) => {
      if (event.type === 'user_seen') {
        if (depth === 0) this.onHeard?.(event.text);
        return;
      }
      if (event.type === 'text_start') {
        this.openText.delete(agent);
        return;
      }
      if (event.type === 'text') {
        if (depth > 0) return;
        const open = this.openText.get(agent);
        if (open) {
          open.text = `${open.text ?? ''}${event.delta}`;
          this.touch(open);
        } else {
          this.openText.set(
            agent,
            this.add({ kind: 'text', agent, depth, text: event.delta }),
          );
        }
        return;
      }
      if (event.type === 'tool') {
        this.openText.delete(agent);
        const step = this.add({
          kind: 'tool',
          agent,
          depth,
          tool: event.name,
          label: toolAction(event.name),
          input: inputLine(event.input),
          status: 'running',
        });
        if (event.id) this.byToolId.set(event.id, step);
        return;
      }
      if (event.type === 'tool_result') {
        const step = this.byToolId.get(event.id);
        if (!step) return;
        step.output =
          event.output.length > LIVE_OUTPUT_MAX
            ? `${event.output.slice(0, LIVE_OUTPUT_MAX)}…`
            : event.output;
        step.status = event.isError ? 'error' : 'done';
        this.touch(step);
      }
    };
  }

  /** A ferramenta deste agente está à espera do sim dele (o cartão aparece no sítio dela). */
  waiting(agent: string, tool: string, approvalId: string): void {
    const step = [...this.steps]
      .reverse()
      .find(
        (entry) =>
          entry.kind === 'tool' &&
          entry.agent === agent &&
          entry.tool === tool &&
          entry.status === 'running' &&
          !entry.approvalId,
      );
    if (!step) return;
    step.status = 'waiting';
    step.approvalId = approvalId;
    this.touch(step);
  }

  /** Ele decidiu o cartão: a ferramenta volta a correr (ou acaba recusada). */
  decided(approvalId: string, approved: boolean): void {
    const step = this.steps.find((entry) => entry.approvalId === approvalId);
    if (!step || step.status !== 'waiting') return;
    step.status = approved ? 'running' : 'error';
    if (!approved) step.output = 'Recusado.';
    this.touch(step);
  }

  /** Os passos que mudaram desde `rev` (a página junta-os pelos ids). */
  since(rev: number): { rev: number; steps: ChatStep[] } {
    return {
      rev: this.rev,
      steps: this.steps
        .filter((step) => step.rev > rev)
        .map(({ rev: _rev, ...step }) => step),
    };
  }

  /** Os passos desta resposta para gravar (os de antes já ficaram com a anterior). */
  takeForAnswer(): ChatStep[] {
    const taken = this.steps.slice(this.savedUpTo);
    this.savedUpTo = this.steps.length;
    this.openText.clear();
    return taken.map(({ rev: _rev, ...step }) => ({
      ...step,
      status: step.status === 'running' ? 'done' : step.status,
      ...(step.output && step.output.length > SAVED_OUTPUT_MAX
        ? { output: `${step.output.slice(0, SAVED_OUTPUT_MAX)}…` }
        : {}),
    }));
  }

  private add(step: Omit<ChatStep, 'id' | 'at'>): LiveStep {
    const live: LiveStep = {
      ...step,
      id: `s${++this.seq}`,
      at: new Date().toISOString(),
      rev: ++this.rev,
    };
    this.steps.push(live);
    if (this.steps.length > MAX_STEPS) {
      const dropped = this.steps.length - MAX_STEPS;
      this.steps.splice(0, dropped);
      this.savedUpTo = Math.max(0, this.savedUpTo - dropped);
    }
    return live;
  }

  private touch(step: LiveStep): void {
    step.rev = ++this.rev;
  }
}
