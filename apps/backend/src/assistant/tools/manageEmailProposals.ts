import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { updateConnectedAccount } from 'src/connected-account/helpers/updateConnectedAccount';
import { UpdateConnectedAccountDto } from 'src/connected-account/dto/update-connected-account.dto';
import { EmailRuleProposalService } from 'src/email-rule-proposal/email-rule-proposal.service';
import type { CronJobService } from 'src/cron-job/cron-job.service';
import { EMAIL_CRON_JOBS } from 'src/email-rule-proposal/emailCronOptions';
import { resolveAccount, describeRule } from './manageEmailRules';

/** O cron job das propostas de cada conta (Apps ligadas → Gmail → Cron jobs). */
const JOB = EMAIL_CRON_JOBS.ruleProposals;
const HOURS = [0, 1, 6, 12, 24, 168] as const;

interface ProposalSettings {
  id: string;
  emailAddress: string | null;
  autoImplementProposalsAfterDays: number | null;
  lastProposalRunAt: Date | null;
}

const everyText = (minutes: number) =>
  !minutes
    ? 'desligadas (só se analisa quando se pede)'
    : minutes === 60
      ? 'ligadas, análise de hora a hora'
      : minutes === 1440
        ? 'ligadas, análise uma vez por dia'
        : minutes === 10080
          ? 'ligadas, análise uma vez por semana'
          : `ligadas, análise de ${minutes / 60} em ${minutes / 60} horas`;

async function intervalOf(
  cronJobs: CronJobService,
  userId: string,
  accountId: string,
) {
  const jobs = await cronJobs.list(userId, { kind: 'account', id: accountId });
  return jobs.find((job) => job.key === JOB)?.intervalMinutes ?? 0;
}

const describeSettings = (account: ProposalSettings, minutes: number) =>
  `Regras propostas de ${account.emailAddress}: ${everyText(minutes)} (é o cron job "Propostas de regras" da conta)` +
  '; implementar sozinhas: ' +
  (account.autoImplementProposalsAfterDays != null
    ? `ao fim de ${account.autoImplementProposalsAfterDays} dias sem mexer`
    : 'nunca') +
  '; última análise: ' +
  (account.lastProposalRunAt
    ? account.lastProposalRunAt.toLocaleString('pt-PT', {
        timeZone: 'Europe/Lisbon',
      })
    : 'nunca') +
  '.';

export async function getProposalSettingsTool(
  accountEmail: string | undefined,
  repository: PrismaConnectedAccountRepository,
  cronJobs: CronJobService,
  userId: string,
): Promise<string> {
  const account = await resolveAccount(accountEmail, repository, userId);
  return describeSettings(
    account,
    await intervalOf(cronJobs, userId, account.id),
  );
}

/**
 * O mesmo que o site: a análise é o cron job "Propostas de regras" da conta, e os dias
 * passam pelo UpdateConnectedAccountDto (1 a 60, ou null = nunca).
 */
export async function setProposalSettingsTool(
  input: {
    accountEmail?: string;
    enabled?: boolean;
    every_hours?: number;
    autoImplementAfterDays?: number | null;
  },
  repository: PrismaConnectedAccountRepository,
  cronJobs: CronJobService,
  userId: string,
): Promise<string> {
  let account = await resolveAccount(input.accountEmail, repository, userId);
  const current = await intervalOf(cronJobs, userId, account.id);
  const hours =
    input.enabled === false
      ? 0
      : input.every_hours !== undefined
        ? input.every_hours
        : input.enabled === true && !current
          ? 24
          : null;
  if (hours !== null) {
    if (!(HOURS as readonly number[]).includes(hours))
      throw new Error('every_hours só pode ser 0, 1, 6, 12, 24 ou 168.');
    await cronJobs.save(userId, { kind: 'account', id: account.id }, JOB, {
      intervalMinutes: hours * 60,
    });
  }

  if (input.autoImplementAfterDays !== undefined) {
    const changes: UpdateConnectedAccountDto = {
      autoImplementProposalsAfterDays: input.autoImplementAfterDays,
    };
    const errors = await validate(
      plainToInstance(UpdateConnectedAccountDto, changes),
    );
    if (errors.length) {
      throw new Error(
        `Valores inválidos: ${errors
          .flatMap((error) => Object.values(error.constraints ?? {}))
          .join('; ')}. Os dias vão de 1 a 60 (ou null = nunca).`,
      );
    }
    account = await updateConnectedAccount(
      account.id,
      userId,
      changes,
      repository,
    );
  }
  return `Feito. ${describeSettings(account, hours !== null ? hours * 60 : current)}`;
}

/** A regra de uma proposta vem em JSON, sem os campos que ficaram por omissão. */
const describeProposedRule = (rule: Record<string, unknown>) =>
  describeRule({
    name: typeof rule.name === 'string' ? rule.name : 'sem nome',
    isActive: rule.isActive !== false,
    fromContains: (rule.fromContains as string[] | undefined) ?? [],
    subjectContains: (rule.subjectContains as string[] | undefined) ?? [],
    keywords: (rule.keywords as string[] | undefined) ?? [],
    mailKind: typeof rule.mailKind === 'string' ? rule.mailKind : 'ANY',
    markAsRead: rule.markAsRead === true,
    markAsImportant: rule.markAsImportant === true,
    markAsStarred: rule.markAsStarred === true,
    removeFromInbox: rule.removeFromInbox === true,
    labelPaths:
      (
        rule.labelPaths as { path: string; labelMode?: string }[] | undefined
      )?.map((entry) => ({
        path: entry.path,
        labelMode: entry.labelMode ?? 'ALL_LEVELS',
      })) ?? [],
  });

export async function listEmailProposalsTool(
  accountEmail: string | undefined,
  repository: PrismaConnectedAccountRepository,
  proposals: EmailRuleProposalService,
  userId: string,
): Promise<string> {
  const account = await resolveAccount(accountEmail, repository, userId);
  const { pending } = await proposals.list(userId, account.id);
  if (!pending.length)
    return `Não há propostas pendentes em ${account.emailAddress}.`;

  return (
    `Propostas pendentes de ${account.emailAddress}:\n` +
    pending
      .map(
        (proposal, index) =>
          `${index + 1}. id ${proposal.id} — ${describeProposedRule(
            proposal.rule as Record<string, unknown>,
          )} — motivo: ${proposal.reason}` +
          (proposal.autoImplementAt
            ? ` — passa a regra sozinha a ${proposal.autoImplementAt.toLocaleDateString('pt-PT')}`
            : ''),
      )
      .join('\n')
  );
}

export async function analyzeEmailProposalsTool(
  accountEmail: string | undefined,
  repository: PrismaConnectedAccountRepository,
  proposals: EmailRuleProposalService,
  userId: string,
): Promise<string> {
  const account = await resolveAccount(accountEmail, repository, userId);
  const result = await proposals.analyzeNow(userId, account.id);
  return (
    `Análise feita em ${account.emailAddress}: ${result.created} propostas novas, ` +
    `${result.updated} atualizadas, ${result.deleted} retiradas, ${result.rejected} rejeitadas por não serem válidas; ` +
    `${result.unlabeled} emails sem marcador analisados.` +
    (result.comment ? ` Comentário: ${result.comment}` : '') +
    ' Usa list_email_proposals para as ver.'
  );
}

export async function implementEmailProposalTool(
  input: { accountEmail?: string; proposalId?: string; all?: boolean },
  repository: PrismaConnectedAccountRepository,
  proposals: EmailRuleProposalService,
  userId: string,
): Promise<string> {
  const account = await resolveAccount(input.accountEmail, repository, userId);
  if (input.all) {
    const { implemented } = await proposals.implementAll(userId, account.id);
    return `Implementei ${implemented} propostas como regras em ${account.emailAddress}.`;
  }
  if (!input.proposalId)
    throw new Error('Diz qual proposta (o id) ou all = true para todas.');
  await proposals.implement(userId, account.id, input.proposalId);
  return `A proposta ${input.proposalId} passou a regra em ${account.emailAddress}.`;
}

export async function dismissEmailProposalTool(
  input: { accountEmail?: string; proposalId: string },
  repository: PrismaConnectedAccountRepository,
  proposals: EmailRuleProposalService,
  userId: string,
): Promise<string> {
  const account = await resolveAccount(input.accountEmail, repository, userId);
  await proposals.dismiss(userId, account.id, input.proposalId);
  return `Recusei a proposta ${input.proposalId} em ${account.emailAddress}.`;
}
