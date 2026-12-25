import { NodeRunner } from './nodeContext';
import { asText } from '../workflow.types';

const TRIGGER_LABEL: Record<string, string> = {
  schedule: 'à hora marcada',
  interval: 'de X em X tempo',
  manual: 'correu à mão',
  jarvis: 'pedido ao Jarvis',
  gmail: 'email novo',
  github: 'issue nova no GitHub',
  retry: 'repetida a partir da falha',
  rerun: 'corrida de novo',
  forEach: 'uma volta de um «Para cada»',
  subworkflow: 'chamada por outro workflow',
  error: 'um workflow falhou',
  column: 'uma tarefa entrou na coluna',
  restart: 'recomeçou depois da anterior',
};

/** Os dados com que a execução começou (à mão "com dados", outro workflow, um erro). */
const inputOf = (triggerData: Record<string, unknown>) =>
  typeof triggerData.data === 'object' &&
  triggerData.data !== null &&
  !Array.isArray(triggerData.data)
    ? (triggerData.data as Record<string, unknown>)
    : null;

/**
 * O "Quando": dá a data e a hora de Lisboa a que a execução começou e, num "Email novo",
 * o email que a disparou (em "email" e nos campos de cima: from, subject, snippet…); num
 * "Issue nova no GitHub", a issue (em "issue" e nos campos de cima: number, title, url…).
 * Com dados de entrada (correr com dados, "Correr workflow", workflow de erro), dá-os em
 * "data" e nos campos de cima.
 */
export const runTrigger: NodeRunner = (context) => {
  const now = new Date();
  const zone = { timeZone: 'Europe/Lisbon' };
  const trigger =
    typeof context.triggerData.trigger === 'string'
      ? context.triggerData.trigger
      : 'manual';
  const email =
    typeof context.triggerData.email === 'object' &&
    context.triggerData.email !== null
      ? (context.triggerData.email as Record<string, unknown>)
      : null;
  const batch = Array.isArray(context.triggerData.emails)
    ? (context.triggerData.emails as Record<string, unknown>[])
    : null;
  if (batch) {
    return Promise.resolve({
      output: {
        date: now.toLocaleDateString('pt-PT', {
          ...zone,
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }),
        time: now.toLocaleTimeString('pt-PT', {
          ...zone,
          hour: '2-digit',
          minute: '2-digit',
        }),
        at: now.toISOString(),
        trigger,
        emails: batch,
        count: batch.length,
        text: batch
          .map(
            (item, index) =>
              `${index + 1}. De: ${asText(item.from)}\nAssunto: ${asText(item.subject)}\n${asText(item.snippet)}`,
          )
          .join('\n\n'),
      },
      summary: `${batch.length} emails novos (em lote)`,
    });
  }
  const issue =
    typeof context.triggerData.issue === 'object' &&
    context.triggerData.issue !== null
      ? (context.triggerData.issue as Record<string, unknown>)
      : null;
  const input = inputOf(context.triggerData);
  const issueText = issue
    ? `#${asText(issue.number)} ${asText(issue.title)}\n${asText(issue.url)}\n\n${asText(issue.body)}`.trim()
    : undefined;
  const emailText = email
    ? `De: ${asText(email.from)}\nAssunto: ${asText(email.subject)}\n${asText(email.text) || asText(email.snippet)}`
    : undefined;
  return Promise.resolve({
    output: {
      date: now.toLocaleDateString('pt-PT', {
        ...zone,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
      time: now.toLocaleTimeString('pt-PT', {
        ...zone,
        hour: '2-digit',
        minute: '2-digit',
      }),
      at: now.toISOString(),
      trigger,
      ...(input ? { ...input, data: input } : {}),
      ...(email ? { ...email, email, text: emailText } : {}),
      ...(issue ? { ...issue, issue, text: issueText } : {}),
    },
    summary: email
      ? `email de ${asText(email.from)}: "${asText(email.subject).slice(0, 80)}"`
      : issue
        ? `issue #${asText(issue.number)} em ${asText(issue.repo)}: "${asText(issue.title).slice(0, 80)}"`
        : `${TRIGGER_LABEL[trigger] ?? trigger}${input ? ` · com dados (${Object.keys(input).slice(0, 5).join(', ')})` : ''}`,
  });
};
