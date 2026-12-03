import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import {
  getMessageHeaders,
  listLabels,
  listMessageRefs,
} from '../google/gmail-api.client';
import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';

/** Os emails recentes da caixa de entrada que se leem para os remetentes mais comuns. */
const SENDER_SAMPLE = 80;
const SENDER_LIMIT = 15;
const HEADER_CONCURRENCY = 5;

export interface EmailRuleSuggestions {
  /** Os caminhos das regras desta conta, com quantas regras usam cada um. */
  paths: { path: string; rules: number }[];
  /** As etiquetas criadas por ele no Gmail (as do sistema ficam de fora). */
  labels: string[];
  /** Os remetentes mais comuns na caixa de entrada (últimos 30 dias). */
  senders: { address: string; name: string; count: number }[];
}

const addressOf = (from: string) =>
  (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();

const nameOf = (from: string) =>
  from
    .replace(/<[^>]*>/, '')
    .replace(/"/g, '')
    .trim();

/**
 * O que o formulário de uma regra sugere enquanto ele escreve: os caminhos das regras que
 * já existem e as etiquetas do Gmail (para os caminhos) e os remetentes mais comuns da
 * caixa de entrada (para o "De"). Uma falha no Gmail não estraga o resto.
 */
export async function emailRuleSuggestions(
  accountId: string,
  emailRuleRepository: PrismaEmailRuleRepository,
  connectedAccountRepository: PrismaConnectedAccountRepository,
): Promise<EmailRuleSuggestions> {
  const rules = await emailRuleRepository.findAllByAccount(accountId);
  const counts = new Map<string, number>();
  for (const rule of rules) {
    for (const { path } of rule.labelPaths) {
      counts.set(path, (counts.get(path) ?? 0) + 1);
    }
  }
  const paths = [...counts.entries()]
    .map(([path, used]) => ({ path, rules: used }))
    .sort((a, b) => b.rules - a.rules || a.path.localeCompare(b.path, 'pt'));

  const accessToken = await ensureFreshAccessToken(
    accountId,
    connectedAccountRepository,
  ).catch(() => null);
  if (!accessToken) return { paths, labels: [], senders: [] };

  const [labels, senders] = await Promise.all([
    listLabels(accessToken)
      .then((items) =>
        items
          .filter((label) => label.id.startsWith('Label_'))
          .map((label) => label.name)
          .sort((a, b) => a.localeCompare(b, 'pt')),
      )
      .catch(() => [] as string[]),
    listMessageRefs(accessToken, 'in:inbox newer_than:30d', SENDER_SAMPLE)
      .then((refs) =>
        mapWithLimit(refs, HEADER_CONCURRENCY, (ref) =>
          getMessageHeaders(accessToken, ref.id).catch(() => null),
        ),
      )
      .then((headers) => {
        const bySender = new Map<
          string,
          { address: string; name: string; count: number }
        >();
        for (const header of headers) {
          if (!header?.from) continue;
          const address = addressOf(header.from);
          const entry = bySender.get(address) ?? {
            address,
            name: nameOf(header.from),
            count: 0,
          };
          entry.count += 1;
          bySender.set(address, entry);
        }
        return [...bySender.values()]
          .sort((a, b) => b.count - a.count)
          .slice(0, SENDER_LIMIT);
      })
      .catch(() => []),
  ]);
  return { paths, labels, senders };
}
