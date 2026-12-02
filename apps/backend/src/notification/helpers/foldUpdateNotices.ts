import {
  Notification,
  NotificationKind,
  Prisma,
} from 'src/generated/prisma/client/client';

const WAITING_PREFIX = 'update-waiting:';
const PROPOSAL_PREFIX = 'doc-proposal:';

/** A atualização de uma pergunta ("update-waiting:<atualização>:<tarefa>"). */
export const waitingUpdateId = (subject: string | null): string | null =>
  subject?.startsWith(WAITING_PREFIX)
    ? subject.slice(WAITING_PREFIX.length).split(':')[0] || null
    : null;

/** A tarefa de uma proposta de documento ("doc-proposal:<proposta>:<tarefa>"). */
const proposalTaskId = (subject: string | null): string | null =>
  subject?.startsWith(PROPOSAL_PREFIX)
    ? subject.slice(PROPOSAL_PREFIX.length).split(':')[1] || null
    : null;

export interface UpdateTarget {
  id: string;
  accountId: string | null;
  hostServerId: string | null;
  boardTaskId: string | null;
  questionOptions: Prisma.JsonValue | null;
}

type Foldable = Pick<
  Notification,
  'id' | 'kind' | 'subject' | 'connectedAccountId' | 'serverConnectionId'
>;

/**
 * A pergunta de uma atualização leva consigo o que é do mesmo assunto: o aviso "tem
 * atualização" da mesma app ou servidor (`related`) e as propostas de documentos da
 * mesma tarefa (`proposals`), com as respostas em botões (`options`). Um cartão por
 * atualização; quando a pergunta fecha, os outros voltam a aparecer sozinhos.
 */
export function foldUpdateNotices<T extends Foldable>(
  active: T[],
  targets: UpdateTarget[],
): (T & {
  related: T[];
  proposals: T[];
  options: Prisma.JsonValue | null;
})[] {
  const folded = new Set<string>();
  const related = new Map<string, T[]>();
  const proposals = new Map<string, T[]>();
  const options = new Map<string, Prisma.JsonValue | null>();
  for (const notification of active) {
    const target = targets.find(
      (item) => item.id === waitingUpdateId(notification.subject),
    );
    if (!target) continue;
    const same = active.filter(
      (other) =>
        other.kind === NotificationKind.APP_UPDATE &&
        !folded.has(other.id) &&
        ((target.accountId !== null &&
          other.connectedAccountId === target.accountId) ||
          (target.hostServerId !== null &&
            other.serverConnectionId === target.hostServerId)),
    );
    const docs = target.boardTaskId
      ? active.filter(
          (other) =>
            !folded.has(other.id) &&
            proposalTaskId(other.subject) === target.boardTaskId,
        )
      : [];
    [...same, ...docs].forEach((other) => folded.add(other.id));
    related.set(notification.id, same);
    proposals.set(notification.id, docs);
    options.set(notification.id, target.questionOptions);
  }
  return active
    .filter((notification) => !folded.has(notification.id))
    .map((notification) => ({
      ...notification,
      related: related.get(notification.id) ?? [],
      proposals: proposals.get(notification.id) ?? [],
      options: options.get(notification.id) ?? null,
    }));
}
