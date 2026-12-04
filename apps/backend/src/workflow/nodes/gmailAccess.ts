import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';

export interface GmailAccount {
  id: string;
  email: string;
}

/** Um email como passa entre nós: o bastante para o ler, mexer nele ou responder. */
export interface EmailItem {
  id: string;
  threadId: string;
  accountId: string;
  account: string;
  from: string;
  subject: string;
  snippet: string;
  text?: string;
  date?: string;
}

/** As contas Gmail escolhidas (todas, sem escolha). */
export async function gmailAccounts(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
  chosen: string[],
): Promise<GmailAccount[]> {
  const all = (await accounts.findAllActiveByUser(userId)).filter(
    (account) =>
      account.provider === ConnectionProvider.GMAIL &&
      (!chosen.length || chosen.includes(account.id)),
  );
  if (!all.length) {
    throw new Error(
      'Não há nenhuma conta Gmail ligada (ou a escolhida já não existe).',
    );
  }
  return all.map((account) => ({
    id: account.id,
    email: account.emailAddress ?? account.id,
  }));
}

/**
 * Os tokens, um por conta e por execução do nó — só de contas Gmail deste utilizador: um id
 * de outra conta (vindo de uma ficha, de um email ou dos dados de um teste) é recusado.
 */
export function tokenCache(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
) {
  const tokens = new Map<string, Promise<string>>();
  let owned: Promise<Set<string>> | null = null;
  return (accountId: string) => {
    if (!tokens.has(accountId)) {
      owned ??= gmailAccounts(accounts, userId, []).then(
        (list) => new Set(list.map((account) => account.id)),
      );
      tokens.set(
        accountId,
        owned.then((ids) => {
          if (!ids.has(accountId)) {
            throw new Error(
              'Essa conta Gmail não é tua (ou já não está ligada).',
            );
          }
          return ensureFreshAccessToken(accountId, accounts);
        }),
      );
    }
    return tokens.get(accountId)!;
  };
}

/**
 * Os emails em que o nó mexe, a partir do texto do campo (já com as fichas trocadas):
 * uma lista de emails (ex.: "{{ler.emails}}"), um email (ex.: "{{quando.email}}") ou
 * ids soltos separados por vírgulas (da conta escolhida no nó).
 */
export function messageTargets(
  rendered: string,
  defaultAccountId: string | null,
): { id: string; accountId: string }[] {
  const text = rendered.trim();
  if (!text) return [];
  const fromValue = (value: unknown): { id: string; accountId: string }[] => {
    if (Array.isArray(value)) return value.flatMap(fromValue);
    if (
      (typeof value === 'string' || typeof value === 'number') &&
      String(value).trim() &&
      defaultAccountId
    ) {
      return [{ id: String(value).trim(), accountId: defaultAccountId }];
    }
    if (typeof value === 'object' && value !== null) {
      const item = value as Record<string, unknown>;
      const accountId =
        typeof item.accountId === 'string' ? item.accountId : defaultAccountId;
      const id =
        typeof item.id === 'string' || typeof item.id === 'number'
          ? String(item.id)
          : '';
      if (id && accountId) return [{ id, accountId }];
      if (item.email) return fromValue(item.email);
    }
    return [];
  };
  try {
    return fromValue(JSON.parse(text));
  } catch {
    return fromValue(text.split(',').map((id) => id.trim()));
  }
}
