/** Quantos pontos abaixo do limite o disco tem de descer para o aviso fechar sozinho. */
export const DISK_CLOSE_MARGIN = 2;

/**
 * O nível abaixo do qual um aviso aberto fecha: o limite menos uma margem (histerese).
 * Sem ela, um disco a oscilar à volta do limite (89,9% ↔ 90,1%) abria e fechava avisos,
 * tarefas e notificações a cada medição.
 */
export function diskCloseLevel(thresholdPercent: number): number {
  return Math.max(0, thresholdPercent - DISK_CLOSE_MARGIN);
}
