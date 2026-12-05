/** Um passo de uma simulação ("Simular tudo"): o que deu, ou porque falhou. */
export interface SimulationStep {
  nodeId: string;
  nodeName: string;
  status: 'DONE' | 'FAILED';
  port: string | null;
  output: Record<string, unknown>;
  summary: string;
  error: string | null;
  /** O passo muda coisas: não correu, mostra o que faria. */
  dryRun: boolean;
  tokens: number;
}

/** O resultado de uma simulação: como acabou e os passos pela ordem em que correram. */
export interface SimulationResult {
  status: 'done' | 'failed';
  error: string | null;
  steps: SimulationStep[];
}
