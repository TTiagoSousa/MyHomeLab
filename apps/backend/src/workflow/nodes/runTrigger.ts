import { NodeRunner } from './nodeContext';
import { asText } from '../workflow.types';

const TRIGGER_LABEL: Record<string, string> = {
  schedule: 'à hora marcada',
  manual: 'correu à mão',
  jarvis: 'pedido ao Jarvis',
  gmail: 'email novo',
};

/**
 * O "Quando": dá a data e a hora de Lisboa a que a execução começou e, num "Email novo",
 * o email que a disparou (em "email" e nos campos de cima: from, subject, snippet…).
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
      ...(email ? { ...email, email, text: emailText } : {}),
    },
    summary: email
      ? `email de ${asText(email.from)}: "${asText(email.subject).slice(0, 80)}"`
      : (TRIGGER_LABEL[trigger] ?? trigger),
  });
};
