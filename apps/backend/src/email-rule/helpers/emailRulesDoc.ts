import { PrismaService } from 'src/prisma/prisma.service';
import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import { archiveDelayText } from './inboxRetention';

/** As versões que ficam de um documento (as mesmas que nos outros). */
const KEEP_VERSIONS = 30;

const days = (count: number) => (count === 1 ? '1 dia' : `${count} dias`);

const list = (values: string[]) =>
  values.map((value) => `"${value}"`).join(', ');

/** As condições de uma regra numa frase ("De contém … e o assunto contém …"). */
function conditionsOf(rule: EmailRuleWithLabelPaths): string {
  const how =
    rule.matchType === 'EXACT'
      ? 'é exatamente'
      : rule.matchType === 'REGEX'
        ? 'bate com a expressão'
        : 'contém';
  const parts = [
    rule.fromContains.length
      ? `o remetente ${how} ${list(rule.fromContains)}`
      : null,
    rule.subjectContains.length
      ? `o assunto ${how} ${list(rule.subjectContains)}`
      : null,
    rule.keywords.length ? `o texto ${how} ${list(rule.keywords)}` : null,
    rule.excludeKeywords.length
      ? `o texto não tem ${list(rule.excludeKeywords)}`
      : null,
    rule.hasAttachment === true
      ? 'tem anexo'
      : rule.hasAttachment === false
        ? 'não tem anexo'
        : null,
    rule.mailKind === 'BULK'
      ? 'é envio em massa (newsletters, publicidade)'
      : rule.mailKind === 'DIRECT'
        ? 'é um envio direto (faturas, avisos)'
        : null,
  ].filter(Boolean);
  if (!parts.length) return 'todos os emails';
  return parts.join(rule.conditionLogic === 'ANY' ? ' **ou** ' : ' **e** ');
}

/** O que a regra faz, por ordem. */
function actionsOf(rule: EmailRuleWithLabelPaths): string[] {
  const actions: string[] = [];
  for (const path of rule.labelPaths) {
    actions.push(
      `etiqueta \`${path.path}\`${path.labelMode === 'LEAF_ONLY' ? ' (só a última)' : ''}`,
    );
  }
  if (rule.markAsRead) actions.push('marca como lido');
  if (rule.markAsImportant)
    actions.push(
      `marca como importante${rule.importantExpiresAfterDays ? ` (deixa de ser ao fim de ${days(rule.importantExpiresAfterDays)})` : ''}${rule.importantExpiresOnStar ? ' (deixa de ser quando se lhe põe estrela)' : ''}`,
    );
  if (rule.markAsStarred)
    actions.push(
      `põe estrela${rule.starredExpiresAfterDays ? ` (tira ao fim de ${days(rule.starredExpiresAfterDays)})` : ''}`,
    );
  if (rule.removeFromInbox)
    actions.push(
      `tira da caixa de entrada${archiveDelayText(rule) ? ` ${archiveDelayText(rule)}` : ''}${rule.removeOnlyIfRead ? ', só se estiver lido' : ''}${rule.markAsReadOnRemove ? ', e marca como lido' : ''}; a conversa sai inteira se o que lá resta são só respostas tuas`,
    );
  if (rule.stopProcessing)
    actions.push('**pára aqui** (as regras abaixo não correm)');
  return actions;
}

/** O título do documento das regras de uma conta (na pasta Apps/Gmail/<email>). */
export const RULES_DOC_TITLE = 'Regras do Gmail';
const RULES_DOC_FOLDER = ['Apps', 'Gmail'];

/**
 * O documento inteiro: as regras da conta por ordem alfabética, cada uma com a posição em
 * que corre (as regras correm de cima para baixo pela ordem da página do Gmail).
 */
export function emailRulesContent(
  title: string,
  email: string,
  rules: EmailRuleWithLabelPaths[],
  at: Date,
): string {
  const when = at.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' });
  const ordered = rules
    .map((rule, index) => ({ rule, position: index + 1 }))
    .sort((a, b) =>
      a.rule.name.localeCompare(b.rule.name, 'pt', { sensitivity: 'base' }),
    );
  const lines = ordered.map(({ rule, position }) => {
    const actions = actionsOf(rule);
    return [
      `### ${rule.name}${rule.isActive ? '' : ' _(desligada)_'}`,
      `- **Corre em:** ${position}.º lugar`,
      `- **Quando:** ${conditionsOf(rule)}`,
      `- **Faz:** ${actions.length ? actions.join(' · ') : 'nada (só serve para parar as de baixo)'}`,
    ].join('\n');
  });
  return [
    `# ${title}`,
    `> **Escrito pelo cron job "Regras para um documento"** a partir das regras de Apps ligadas → Gmail → Regras (atualizado a ${when}). Cada vez que corre reescreve este documento (a versão anterior fica guardada): muda-se a regra na página do Gmail (ou pede-se ao agente), não aqui.`,
    `As regras de **${email}** por ordem alfabética. Correm de cima para baixo pela ordem da página do Gmail: o lugar de cada uma está em "Corre em".`,
    rules.length ? lines.join('\n\n') : 'Sem regras.',
  ].join('\n\n');
}

/** A pasta Apps/Gmail/<email> dos Documentos (cria as que faltarem). */
async function rulesFolder(
  prisma: PrismaService,
  userId: string,
  email: string,
): Promise<string> {
  let parentId: string | null = null;
  for (const name of [...RULES_DOC_FOLDER, email]) {
    const found: { id: string } | null = await prisma.docSection.findFirst({
      where: { userId, name, parentId },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    const section: { id: string } =
      found ??
      (await prisma.docSection.create({
        data: { userId, name, parentId },
        select: { id: true },
      }));
    parentId = section.id;
  }
  return parentId!;
}

/**
 * O cron job "Regras para um documento": escreve as regras desta conta no documento dela
 * (`Regras do Gmail`, ligado à conta, na pasta Apps/Gmail/<email>; criado da primeira vez,
 * e outra vez se for apagado), guardando a versão anterior como os outros. Se ele o mudar
 * de pasta, fica onde está. Devolve quantas regras são.
 */
export async function writeAccountRulesDoc(
  prisma: PrismaService,
  userId: string,
  accountId: string,
) {
  const account = await prisma.connectedAccount.findFirst({
    where: { id: accountId, userId },
    select: {
      emailAddress: true,
      emailRules: {
        orderBy: { order: 'asc' },
        include: { labelPaths: { orderBy: { order: 'asc' } } },
      },
    },
  });
  if (!account) throw new Error('A conta já não existe.');
  const email = account.emailAddress ?? 'Conta sem email';
  const content = emailRulesContent(
    RULES_DOC_TITLE,
    email,
    account.emailRules,
    new Date(),
  );

  const doc = await prisma.doc.findFirst({
    where: {
      userId,
      title: RULES_DOC_TITLE,
      links: { some: { type: 'APP', targetId: accountId } },
    },
    orderBy: { createdAt: 'asc' },
  });
  if (!doc) {
    await prisma.doc.create({
      data: {
        userId,
        title: RULES_DOC_TITLE,
        kind: 'RULES',
        content,
        summary: `As regras do Gmail de ${email}, por ordem alfabética (escrito pelo cron job).`,
        tags: ['gmail', 'regras'],
        updatedBy: 'MyHomeLab',
        sectionId: await rulesFolder(prisma, userId, email),
        links: {
          create: {
            type: 'APP',
            targetId: accountId,
            label: `Gmail · ${email}`,
          },
        },
      },
    });
    return account.emailRules.length;
  }

  // Os primeiros foram criados como registo (iam para o Histórico e não para a pasta).
  if (doc.kind !== 'RULES')
    await prisma.doc.update({
      where: { id: doc.id },
      data: { kind: 'RULES' },
    });

  // A linha de cima tem a hora: só se escreve (e guarda versão) quando as regras mudam.
  const withoutStamp = (text: string) =>
    text.replace(/^> \*\*Escrito pelo cron job.*$/m, '');
  if (withoutStamp(content) !== withoutStamp(doc.content)) {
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
        data: { content, updatedBy: 'MyHomeLab' },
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
  return account.emailRules.length;
}
