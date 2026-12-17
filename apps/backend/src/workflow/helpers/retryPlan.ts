/** Um passo de uma execução, só com o que a nova tentativa precisa. */
interface RetryStep {
  nodeId: string;
  status: string;
  port: string | null;
  output: unknown;
}

/**
 * Continuar uma execução falhada a partir do passo que falhou: o `seed` leva o que os
 * passos feitos já deram (também os que falharam e seguiram em frente, pela saída "erro"
 * ou com "Se falhar: continuar") — esses não voltam a
 * correr — e a fila é o passo que falhou mais os ramos que faltavam. Sem passo falhado
 * (parou num «Parar» com falha ou antes de começar): null.
 */
export function retryPlan(
  steps: RetryStep[],
  oldSeed: Record<string, unknown>,
  oldPending: string[],
): { pending: string[]; seed: Record<string, unknown> } | null {
  const failed = [...steps]
    .reverse()
    .find((step) => step.status === 'FAILED' && !step.port);
  if (!failed) return null;
  const seed: Record<string, unknown> = { ...oldSeed };
  for (const step of steps) {
    const handledFailure = step.status === 'FAILED' && Boolean(step.port);
    if (step.status === 'DONE' || handledFailure)
      seed[step.nodeId] = step.output ?? {};
  }
  const pending = [...new Set([failed.nodeId, ...oldPending])].filter(
    (id) => id === failed.nodeId || !(id in seed),
  );
  return { pending, seed };
}
