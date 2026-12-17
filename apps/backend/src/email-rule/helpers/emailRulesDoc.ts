import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import { archiveDelayText } from './inboxRetention';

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

/** O título do documento das regras de uma conta (e do de todas as contas). */
export const RULES_DOC_TITLE = 'Regras do Gmail';

/** A primeira linha depois do título: tem a hora, por isso não conta para "mudou". */
const stampLine = (at: Date) =>
  `> **Escrito pelo cron job "Regras para um documento"** a partir das regras de Apps ligadas → Gmail → Regras (atualizado a ${at.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}). Cada vez que corre reescreve este documento (a versão anterior fica guardada): muda-se a regra na página do Gmail (ou pede-se ao agente), não aqui.`;

/** O texto sem a linha da hora, para comparar duas escritas. */
export const withoutStamp = (text: string) =>
  text.replace(/^> \*\*Escrito pelo cron job.*$/m, '');

/** Uma regra em Markdown, com o lugar em que corre (1 = a primeira). */
export function ruleBlock(
  rule: EmailRuleWithLabelPaths,
  position: number,
  heading = '###',
): string {
  const actions = actionsOf(rule);
  return [
    `${heading} ${rule.name}${rule.isActive ? '' : ' _(desligada)_'}`,
    `- **Corre em:** ${position}.º lugar`,
    `- **Quando:** ${conditionsOf(rule)}`,
    `- **Faz:** ${actions.length ? actions.join(' · ') : 'nada (só serve para parar as de baixo)'}`,
  ].join('\n');
}

/** As regras de uma conta por ordem alfabética (o lugar de cada uma é o da página). */
function ruleBlocks(rules: EmailRuleWithLabelPaths[]): string {
  if (!rules.length) return 'Sem regras.';
  return rules
    .map((rule, index) => ({ rule, position: index + 1 }))
    .sort((a, b) =>
      a.rule.name.localeCompare(b.rule.name, 'pt', { sensitivity: 'base' }),
    )
    .map(({ rule, position }) => ruleBlock(rule, position))
    .join('\n\n');
}

const ORDER_NOTE =
  'Correm de cima para baixo pela ordem da página do Gmail: o lugar de cada uma está em "Corre em".';

/**
 * O documento de uma conta: as regras por ordem alfabética, cada uma com a posição em
 * que corre (as regras correm de cima para baixo pela ordem da página do Gmail).
 */
export function emailRulesContent(
  title: string,
  email: string,
  rules: EmailRuleWithLabelPaths[],
  at: Date,
): string {
  return [
    `# ${title}`,
    stampLine(at),
    `As regras de **${email}** por ordem alfabética. ${ORDER_NOTE}`,
    ruleBlocks(rules),
  ].join('\n\n');
}

/** O documento de todas as contas: uma secção por conta. */
export function allAccountsRulesContent(
  accounts: { email: string; rules: EmailRuleWithLabelPaths[] }[],
  at: Date,
): string {
  return [
    `# ${RULES_DOC_TITLE}`,
    stampLine(at),
    `As regras de cada conta por ordem alfabética. ${ORDER_NOTE}`,
    ...accounts.map(
      (account) => `## ${account.email}\n\n${ruleBlocks(account.rules)}`,
    ),
  ].join('\n\n');
}

/** O documento de uma só regra. */
export function singleRuleContent(
  rule: EmailRuleWithLabelPaths,
  position: number,
  email: string,
  at: Date,
): string {
  return [
    `# ${rule.name}`,
    stampLine(at),
    `Uma das regras de **${email}**. ${ORDER_NOTE}`,
    ruleBlock(rule, position, '##'),
  ].join('\n\n');
}
