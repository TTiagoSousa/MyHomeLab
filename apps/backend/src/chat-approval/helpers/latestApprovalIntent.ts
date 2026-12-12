import {
  approvalIntent,
  type ApprovalIntent,
  type PendingCard,
} from './approvalIntent';

/**
 * O que as mensagens dele desta volta decidem: a que abriu a volta e as que escreveu
 * enquanto a equipa trabalhava (pela ordem em que chegaram). Vale a mais recente que é
 * um sim ou um não explícito — um "aprovo" escrito a meio conta, e um "não" depois de um
 * "sim" ganha. Sem nenhuma, fica o porquê da mais recente.
 */
export function latestApprovalIntent(
  messages: (string | undefined)[],
  cards: PendingCard[],
): ApprovalIntent | string {
  const written = messages.filter((text): text is string =>
    Boolean(text?.trim()),
  );
  if (!written.length) return approvalIntent(undefined, cards);
  let newestReason: string | null = null;
  for (const text of [...written].reverse()) {
    const intent = approvalIntent(text, cards);
    if (typeof intent !== 'string') return intent;
    newestReason ??= intent;
  }
  return newestReason!;
}
