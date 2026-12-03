import { EmailRule } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import {
  buildGmailQuery,
  getMessageOverview,
  listMessageRefs,
} from '../google/gmail-api.client';
import { CreateEmailRuleDto } from '../dto/create-email-rule.dto';
import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import { assertSafePatterns } from './assertSafePatterns';
import { filterPreciseMatches } from './runEmailRules';

/** Quanto para trás se procura e quantos se contam no máximo (um teste, não uma execução). */
const PREVIEW_WINDOW = 'newer_than:90d';
const PREVIEW_CAP = 100;
const PREVIEW_SAMPLES = 3;

export interface EmailRulePreview {
  count: number;
  /** Chegou ao máximo: há pelo menos `count`. */
  capped: boolean;
  /** Sem nenhuma condição, a regra apanhava todos os emails. */
  matchesEverything: boolean;
  samples: {
    from: string;
    subject: string;
    receivedAt: Date | null;
    inInbox: boolean;
  }[];
}

/**
 * "Testar" no formulário: quantos emails dos últimos 90 dias as condições apanhavam e
 * três exemplos, com a mesma pesquisa e o mesmo filtro fino do runEmailRules. Não
 * muda nada no Gmail.
 */
export async function previewEmailRule(
  accountId: string,
  dto: CreateEmailRuleDto,
  connectedAccountRepository: PrismaConnectedAccountRepository,
): Promise<EmailRulePreview> {
  assertSafePatterns(dto);
  const rule = {
    fromContains: dto.fromContains ?? [],
    subjectContains: dto.subjectContains ?? [],
    keywords: dto.keywords ?? [],
    excludeKeywords: dto.excludeKeywords ?? [],
    matchType: dto.matchType ?? 'CONTAINS',
    mailKind: dto.mailKind ?? 'ANY',
    conditionLogic: dto.conditionLogic ?? 'ALL',
    hasAttachment: dto.hasAttachment ?? null,
  } as unknown as EmailRule & EmailRuleWithLabelPaths;
  const conditions = buildGmailQuery(rule, 'ALL');
  const matchesEverything =
    !conditions &&
    rule.mailKind === 'ANY' &&
    !(
      rule.matchType === 'REGEX' &&
      (rule.fromContains.length || rule.subjectContains.length)
    );

  const accessToken = await ensureFreshAccessToken(
    accountId,
    connectedAccountRepository,
  );
  const refs = await listMessageRefs(
    accessToken,
    `${conditions} ${PREVIEW_WINDOW} -in:sent`.trim(),
    PREVIEW_CAP,
  );
  const matched = await filterPreciseMatches(
    rule,
    accessToken,
    refs.map((ref) => ref.id),
  );
  const samples = await mapWithLimit(
    matched.slice(0, PREVIEW_SAMPLES),
    PREVIEW_SAMPLES,
    async (id) => {
      const overview = await getMessageOverview(accessToken, id);
      return {
        from: overview.from,
        subject: overview.subject,
        receivedAt: overview.receivedAt,
        inInbox: overview.inInbox,
      };
    },
  );
  return {
    count: matched.length,
    capped: refs.length >= PREVIEW_CAP,
    matchesEverything,
    samples,
  };
}
