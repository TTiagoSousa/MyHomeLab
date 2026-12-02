/**
 * As respostas de uma pergunta de atualização, que ele escolhe num botão (nas
 * Notificações e na tarefa). "install" é o "Sim, instalar" da versão da tarefa; "reply"
 * vai ao agente como um comentário dele ("A) …"), para o agente fazer o que diz.
 */
export interface QuestionOption {
  key: string;
  label: string;
  action: 'install' | 'reply';
  recommended: boolean;
  /** Ele já escolheu esta: os botões escondem-se até haver outra pergunta. */
  chosen?: boolean;
}

const KEYS = ['A', 'B', 'C', 'D'];
const LABEL_MAX = 120;
// O botão já mostra a letra: "A) Instalar" ficava "A  A) Instalar".
const LETTER_PREFIX = /^\(?[A-D]\s*[).:·—–-]\s*/i;

/** As opções que vêm do agente, limpas; null = sem botões. Texto de erro se estiverem mal. */
export function cleanQuestionOptions(
  input: unknown,
): { options: QuestionOption[] | null } | { error: string } {
  if (input === undefined || input === null) return { options: null };
  if (!Array.isArray(input)) return { error: 'options tem de ser uma lista.' };
  if (!input.length) return { options: null };
  if (input.length < 2 || input.length > KEYS.length) {
    return { error: `options leva de 2 a ${KEYS.length} respostas.` };
  }
  const options: QuestionOption[] = [];
  for (const [index, raw] of input.entries()) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const label =
      typeof item.label === 'string'
        ? item.label.trim().replace(LETTER_PREFIX, '').slice(0, LABEL_MAX)
        : '';
    if (!label) return { error: 'Cada opção precisa de um label curto.' };
    const action = item.action === 'install' ? 'install' : 'reply';
    options.push({
      key: KEYS[index],
      label,
      action,
      recommended: item.recommended === true,
    });
  }
  if (options.filter((option) => option.recommended).length > 1) {
    return { error: 'Só uma opção pode ser a recomendada.' };
  }
  if (options.filter((option) => option.action === 'install').length > 1) {
    return { error: 'Só uma opção pode ser "install" (o "Sim, instalar").' };
  }
  return { options };
}

/** A opção que ele escolheu num botão: o comentário começa por "A) …". */
export function chosenOption(
  text: string,
  options: unknown,
): QuestionOption | null {
  const key = /^([A-D])\)/.exec(text.trim())?.[1];
  if (!key || !Array.isArray(options)) return null;
  return (
    (options as QuestionOption[]).find((option) => option.key === key) ?? null
  );
}

/** As opções com a escolhida marcada (o que fica gravado depois de ele carregar num botão). */
export function markChosen(
  options: unknown,
  chosen: QuestionOption,
): QuestionOption[] {
  return (options as QuestionOption[]).map((option) => ({
    ...option,
    chosen: option.key === chosen.key,
  }));
}
