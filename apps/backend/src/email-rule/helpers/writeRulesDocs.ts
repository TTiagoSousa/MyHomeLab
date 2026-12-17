import { PrismaService } from 'src/prisma/prisma.service';
import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import {
  allAccountsRulesContent,
  emailRulesContent,
  RULES_DOC_TITLE,
  singleRuleContent,
  withoutStamp,
} from './emailRulesDoc';

/** Como o passo "Regras do email para um documento" arruma as regras. */
export const RULES_DOC_LAYOUTS = ['perAccount', 'single', 'perRule'] as const;
export type RulesDocLayout = (typeof RULES_DOC_LAYOUTS)[number];

export interface RulesDocOptions {
  layout: RulesDocLayout;
  /** A pasta escolhida no passo; sem ela, Apps/Gmail. */
  sectionId: string | null;
}

/** As versões que ficam de um documento (as mesmas que nos outros). */
const KEEP_VERSIONS = 30;
const DEFAULT_FOLDER = ['Apps', 'Gmail'];
/** Onde vão os documentos das regras que se apagaram (dentro da pasta da conta). */
const DELETED_RULES_FOLDER = 'Regras apagadas';
export const ALL_ACCOUNTS_KEY = 'all';
export const ruleKey = (ruleId: string) => `rule:${ruleId}`;

interface PlacedDoc {
  id: string;
  title: string;
  content: string;
  kind: string;
  sectionId: string | null;
  parentId: string | null;
  placedSectionId: string | null;
  updatedBy: string | null;
}

interface Account {
  id: string;
  email: string;
  rules: EmailRuleWithLabelPaths[];
}

/** A subpasta com este nome (cria-a se faltar). */
async function childSection(
  prisma: PrismaService,
  userId: string,
  parentId: string | null,
  name: string,
): Promise<string> {
  const found = await prisma.docSection.findFirst({
    where: { userId, name, parentId },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (found) return found.id;
  const created = await prisma.docSection.create({
    data: { userId, name, parentId },
    select: { id: true },
  });
  return created.id;
}

/** A pasta do passo: a escolhida (tem de ser dele) ou Apps/Gmail. */
async function baseSection(
  prisma: PrismaService,
  userId: string,
  sectionId: string | null,
): Promise<string> {
  if (sectionId) {
    const chosen = await prisma.docSection.findFirst({
      where: { id: sectionId, userId },
      select: { id: true },
    });
    if (!chosen)
      throw new Error(
        'A pasta escolhida no passo já não existe: escolhe outra nos Documentos.',
      );
    return chosen.id;
  }
  let parentId: string | null = null;
  for (const name of DEFAULT_FOLDER)
    parentId = await childSection(prisma, userId, parentId, name);
  return parentId!;
}

/**
 * Para onde vai um documento que já existe. Só se muda quando a pasta do passo mudou
 * (ou é a primeira vez com uma pasta escolhida): se ele o pôs noutro sítio e a pasta do
 * passo é a mesma, fica onde está.
 */
function placement(doc: PlacedDoc, target: string, chosenFolder: boolean) {
  if (doc.placedSectionId === target) return null;
  if (!doc.placedSectionId && (doc.sectionId === target || !chosenFolder))
    return { placedSectionId: target };
  return { sectionId: target, parentId: null, placedSectionId: target };
}

/** Escreve o texto (guarda a versão anterior) só quando as regras mudaram. */
async function writeContent(
  prisma: PrismaService,
  doc: PlacedDoc,
  title: string,
  content: string,
) {
  const textChanged = withoutStamp(content) !== withoutStamp(doc.content);
  if (!textChanged && title === doc.title) return;
  await prisma.$transaction([
    prisma.docVersion.create({
      data: {
        docId: doc.id,
        title: doc.title,
        content: doc.content,
        editedBy: doc.updatedBy ?? 'user',
      },
    }),
    prisma.doc.update({
      where: { id: doc.id },
      data: { title, content, updatedBy: 'MyHomeLab' },
    }),
  ]);
  const old = await prisma.docVersion.findMany({
    where: { docId: doc.id },
    orderBy: { createdAt: 'desc' },
    skip: KEEP_VERSIONS,
    select: { id: true },
  });
  if (old.length)
    await prisma.docVersion.deleteMany({
      where: { id: { in: old.map((version) => version.id) } },
    });
}

/** Cria ou atualiza um documento de regras e põe-no na pasta certa. */
async function saveDoc(
  prisma: PrismaService,
  userId: string,
  found: PlacedDoc | null,
  doc: {
    title: string;
    content: string;
    summary: string;
    rulesKey: string | null;
    accounts: { id: string; email: string }[];
  },
  target: string,
  chosenFolder: boolean,
) {
  if (!found) {
    await prisma.doc.create({
      data: {
        userId,
        title: doc.title,
        kind: 'RULES',
        content: doc.content,
        summary: doc.summary,
        tags: ['gmail', 'regras'],
        updatedBy: 'MyHomeLab',
        rulesKey: doc.rulesKey,
        sectionId: target,
        placedSectionId: target,
        links: {
          create: doc.accounts.map((account) => ({
            type: 'APP' as const,
            targetId: account.id,
            label: `Gmail · ${account.email}`,
          })),
        },
      },
    });
    return;
  }
  const move = placement(found, target, chosenFolder);
  // Os primeiros foram criados como registo (iam para o Histórico e não para a pasta).
  if (move || found.kind !== 'RULES')
    await prisma.doc.update({
      where: { id: found.id },
      data: { ...(move ?? {}), kind: 'RULES' },
    });
  await writeContent(prisma, found, doc.title, doc.content);
  const linked = await prisma.docLink.findMany({
    where: { docId: found.id, type: 'APP' },
    select: { targetId: true },
  });
  const have = new Set(linked.map((link) => link.targetId));
  for (const account of doc.accounts.filter((entry) => !have.has(entry.id)))
    await prisma.docLink.create({
      data: {
        docId: found.id,
        type: 'APP',
        targetId: account.id,
        label: `Gmail · ${account.email}`,
      },
    });
}

const PLACED_SELECT = {
  id: true,
  title: true,
  content: true,
  kind: true,
  sectionId: true,
  parentId: true,
  placedSectionId: true,
  updatedBy: true,
} as const;

/** Um documento por conta: <pasta>/<email>/Regras do Gmail. */
async function writePerAccount(
  prisma: PrismaService,
  userId: string,
  account: Account,
  base: string,
  chosenFolder: boolean,
  at: Date,
) {
  const found = await prisma.doc.findFirst({
    where: {
      userId,
      title: RULES_DOC_TITLE,
      rulesKey: null,
      links: { some: { type: 'APP', targetId: account.id } },
    },
    orderBy: { createdAt: 'asc' },
    select: PLACED_SELECT,
  });
  await saveDoc(
    prisma,
    userId,
    found,
    {
      title: RULES_DOC_TITLE,
      content: emailRulesContent(
        RULES_DOC_TITLE,
        account.email,
        account.rules,
        at,
      ),
      summary: `As regras do Gmail de ${account.email}, por ordem alfabética (escrito pelo cron job).`,
      rulesKey: null,
      accounts: [account],
    },
    await childSection(prisma, userId, base, account.email),
    chosenFolder,
  );
}

/** Um só documento com todas as contas: <pasta>/Regras do Gmail. */
async function writeSingle(
  prisma: PrismaService,
  userId: string,
  accounts: Account[],
  base: string,
  chosenFolder: boolean,
  at: Date,
) {
  const found = await prisma.doc.findFirst({
    where: { userId, rulesKey: ALL_ACCOUNTS_KEY },
    orderBy: { createdAt: 'asc' },
    select: PLACED_SELECT,
  });
  await saveDoc(
    prisma,
    userId,
    found,
    {
      title: RULES_DOC_TITLE,
      content: allAccountsRulesContent(accounts, at),
      summary: `As regras do Gmail de ${accounts.map((account) => account.email).join(', ')}, por conta (escrito pelo cron job).`,
      rulesKey: ALL_ACCOUNTS_KEY,
      accounts,
    },
    base,
    chosenFolder,
  );
}

/**
 * Um documento por regra: <pasta>/<email>/<nome da regra>. Uma regra com outro nome
 * atualiza o mesmo documento; o de uma regra apagada vai para <email>/Regras apagadas
 * (fica com as versões e deixa de ser escrito pelo passo).
 */
async function writePerRule(
  prisma: PrismaService,
  userId: string,
  account: Account,
  base: string,
  chosenFolder: boolean,
  at: Date,
) {
  const folder = await childSection(prisma, userId, base, account.email);
  for (const [index, rule] of account.rules.entries()) {
    const found = await prisma.doc.findFirst({
      where: { userId, rulesKey: ruleKey(rule.id) },
      orderBy: { createdAt: 'asc' },
      select: PLACED_SELECT,
    });
    await saveDoc(
      prisma,
      userId,
      found,
      {
        title: rule.name,
        content: singleRuleContent(rule, index + 1, account.email, at),
        summary: `A regra do Gmail "${rule.name}" de ${account.email} (escrito pelo cron job).`,
        rulesKey: ruleKey(rule.id),
        accounts: [account],
      },
      folder,
      chosenFolder,
    );
  }
  const current = new Set(account.rules.map((rule) => ruleKey(rule.id)));
  const leftovers = await prisma.doc.findMany({
    where: {
      userId,
      rulesKey: { startsWith: 'rule:' },
      links: { some: { type: 'APP', targetId: account.id } },
    },
    select: { id: true, rulesKey: true },
  });
  const gone = leftovers.filter((doc) => !current.has(doc.rulesKey ?? ''));
  if (!gone.length) return;
  const deleted = await childSection(
    prisma,
    userId,
    folder,
    DELETED_RULES_FOLDER,
  );
  for (const doc of gone)
    await prisma.doc.update({
      where: { id: doc.id },
      data: {
        rulesKey: null,
        sectionId: deleted,
        parentId: null,
        placedSectionId: null,
      },
    });
}

/**
 * O passo "Regras do email para um documento": escreve as regras das contas no(s)
 * documento(s) da forma escolhida, guardando a versão anterior como os outros. Mudar a
 * forma não apaga os documentos da forma anterior. Devolve quantas regras tem cada conta.
 */
export async function writeRulesDocs(
  prisma: PrismaService,
  userId: string,
  accountIds: string[],
  options: RulesDocOptions,
  at = new Date(),
): Promise<{ accountId: string; email: string; written: number }[]> {
  const rows = await prisma.connectedAccount.findMany({
    where: { id: { in: accountIds }, userId },
    select: {
      id: true,
      emailAddress: true,
      emailRules: {
        orderBy: { order: 'asc' },
        include: { labelPaths: { orderBy: { order: 'asc' } } },
      },
    },
  });
  if (!rows.length) throw new Error('A conta já não existe.');
  const accounts: Account[] = accountIds
    .map((id) => rows.find((row) => row.id === id))
    .filter((row): row is (typeof rows)[number] => Boolean(row))
    .map((row) => ({
      id: row.id,
      email: row.emailAddress ?? 'Conta sem email',
      rules: row.emailRules,
    }));
  const base = await baseSection(prisma, userId, options.sectionId);
  const chosenFolder = Boolean(options.sectionId);

  if (options.layout === 'single')
    await writeSingle(prisma, userId, accounts, base, chosenFolder, at);
  else
    for (const account of accounts) {
      if (options.layout === 'perRule')
        await writePerRule(prisma, userId, account, base, chosenFolder, at);
      else
        await writePerAccount(prisma, userId, account, base, chosenFolder, at);
    }

  return accounts.map((account) => ({
    accountId: account.id,
    email: account.email,
    written: account.rules.length,
  }));
}
