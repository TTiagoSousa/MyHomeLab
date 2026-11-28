import { PrismaService } from 'src/prisma/prisma.service';
import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';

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
      `tira da caixa de entrada${rule.removeFromInboxAfterDays ? ` ao fim de ${days(rule.removeFromInboxAfterDays)}` : ''}${rule.removeOnlyIfRead ? ', só se estiver lido' : ''}${rule.markAsReadOnRemove ? ', e marca como lido' : ''}; a conversa sai inteira se o que lá resta são só respostas tuas`,
    );
  if (rule.stopProcessing)
    actions.push('**pára aqui** (as regras abaixo não correm)');
  return actions;
}

/** O documento inteiro: as contas e, em cada uma, as regras pela ordem em que correm. */
export function emailRulesContent(
  title: string,
  accounts: { email: string; rules: EmailRuleWithLabelPaths[] }[],
  at: Date,
): string {
  const when = at.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' });
  const sections = accounts.map(({ email, rules }) => {
    if (!rules.length) return `## ${email}\n\nSem regras.`;
    const lines = rules.map((rule, index) => {
      const actions = actionsOf(rule);
      return [
        `### ${index + 1}. ${rule.name}${rule.isActive ? '' : ' _(desligada)_'}`,
        `- **Quando:** ${conditionsOf(rule)}`,
        `- **Faz:** ${actions.length ? actions.join(' · ') : 'nada (só serve para parar as de baixo)'}`,
      ].join('\n');
    });
    return `## ${email}\n\n${lines.join('\n\n')}`;
  });
  return [
    `# ${title}`,
    `> **Escrito pelo cron job "Regras para um documento"** a partir das regras de Apps ligadas → Gmail → Regras (atualizado a ${when}). Cada vez que corre reescreve este documento (a versão anterior fica guardada): muda-se a regra na página do Gmail (ou pede-se ao agente), não aqui.`,
    'As regras correm de cima para baixo, em cada conta.',
    ...sections,
  ].join('\n\n');
}

/**
 * O cron job "Regras para um documento": escreve as regras desta conta no documento que
 * ele escolheu, guardando a versão anterior como os outros. Devolve quantas regras são.
 */
export async function writeAccountRulesDoc(
  prisma: PrismaService,
  userId: string,
  accountId: string,
  docId: string,
) {
  const [account, doc] = await Promise.all([
    prisma.connectedAccount.findFirst({
      where: { id: accountId, userId },
      select: {
        emailAddress: true,
        emailRules: {
          orderBy: { order: 'asc' },
          include: { labelPaths: { orderBy: { order: 'asc' } } },
        },
      },
    }),
    prisma.doc.findFirst({ where: { id: docId, userId } }),
  ]);
  if (!account) throw new Error('A conta já não existe.');
  if (!doc)
    throw new Error(
      'O documento escolhido já não existe: escolhe outro nas opções.',
    );
  const content = emailRulesContent(
    doc.title,
    [
      {
        email: account.emailAddress ?? 'Conta sem email',
        rules: account.emailRules,
      },
    ],
    new Date(),
  );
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
