import type { ModelUsage } from 'src/ai-credential/ai-usage.service';

/**
 * Os tokens de entrada novos de uma resposta: os frescos mais os que entraram na
 * cache. A leitura da cache fica de fora — numa corrida com muitas voltas o mesmo
 * prefixo é relido a cada volta, e somá-lo dava totais muito acima do que foi gasto.
 * Sem a divisão (um modelo que só dá o total), fica o total.
 */
export function newInputTokens(usage: ModelUsage): number {
  if (usage.fresh === undefined) return usage.input;
  return usage.fresh + (usage.cacheWrite ?? 0);
}
