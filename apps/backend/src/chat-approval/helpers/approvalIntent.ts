/** Um cartão por decidir: o id e o texto que o descreve (para ele o nomear). */
export interface PendingCard {
  id: string;
  text: string;
}

export interface ApprovalIntent {
  decision: 'approve' | 'reject';
  id: string;
}

/** Palavras de um sim (pt, en, es), já sem acentos. */
const APPROVE = new Set([
  'sim',
  'aprovo',
  'aprovado',
  'aprova',
  'pode',
  'podes',
  'ok',
  'okay',
  'okey',
  'envia',
  'enviar',
  'manda',
  'avanca',
  'confirmo',
  'confirmado',
  'confirma',
  'faz',
  'faca',
  'claro',
  'certo',
  'segue',
  'apaga',
  'corre',
  'executa',
  'reinicia',
  'instala',
  'yes',
  'yep',
  'yeah',
  'approve',
  'approved',
  'go',
  'ahead',
  'send',
  'sure',
  'si',
  'apruebo',
  'aprobado',
  'adelante',
  'vale',
  'dale',
  'hazlo',
]);

/** Palavras de um não (pt, en, es), já sem acentos. */
const REJECT = new Set([
  'nao',
  'recuso',
  'recusa',
  'recusado',
  'cancela',
  'cancelar',
  'cancelado',
  'esquece',
  'no',
  'nope',
  'reject',
  'rejected',
  'cancel',
  'dont',
  'rechazo',
  'rechazar',
  'cancelalo',
]);

/** O que pode acompanhar o sim ou o não sem mudar o sentido. */
const FILLER = new Set([
  'por',
  'favor',
  'obrigado',
  'obrigada',
  'jarvis',
  'please',
  'thanks',
  'thank',
  'you',
  'gracias',
  'do',
  'it',
  'that',
  'this',
  'o',
  'a',
  'os',
  'as',
  'e',
  'y',
  'and',
  'the',
  'el',
  'la',
  'isso',
  'isto',
  'esse',
  'essa',
  'eso',
  'esto',
  'agora',
  'now',
  'ahora',
  'ja',
  'envies',
  'facas',
  'mandes',
  'apagues',
  'corras',
  'cartao',
  'card',
  'tarjeta',
  'email',
]);

/** A mensagem em palavras: minúsculas, sem acentos nem pontuação. */
export function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9-]+/)
    .filter(Boolean);
}

const MAX_LENGTH = 160;
const MAX_WORDS = 16;

/**
 * O que a mensagem dele desta volta decide, ou porque é que não decide nada. Só uma
 * mensagem curta e explícita conta ("sim", "aprovo", "envia", "não", "ok, apaga o
 * snapshot"): uma frase com outro pedido, um "sim, mas…" ou palavras que não se percebem
 * não aprovam nada. O cartão é o único por decidir, ou o que a mensagem nomeia (o id ou
 * palavras do que ele faz). Uma palavra de recusa ganha sempre.
 */
export function approvalIntent(
  message: string | undefined,
  cards: PendingCard[],
): ApprovalIntent | string {
  const text = (message ?? '').trim();
  if (!text) {
    return 'Recusado: não há uma mensagem dele nesta volta. Ele decide no cartão.';
  }
  if (!cards.length) return 'Não há cartões por decidir nesta conversa.';
  const tokens = words(text);
  if (text.length > MAX_LENGTH || tokens.length > MAX_WORDS) {
    return 'Recusado: só uma resposta curta e explícita dele ("sim", "aprovo", "não") decide um cartão. Pergunta-lhe se aprova, ou ele carrega no cartão.';
  }
  const cardWords = cards.map((card) => ({
    id: card.id,
    words: new Set([card.id.toLowerCase(), ...words(card.text)]),
  }));
  const naming: string[] = [];
  let approve = false;
  let reject = false;
  for (const token of tokens) {
    if (REJECT.has(token)) reject = true;
    else if (APPROVE.has(token)) approve = true;
    else if (FILLER.has(token)) continue;
    else if (cardWords.some((card) => card.words.has(token)))
      naming.push(token);
    else
      return 'Recusado: a mensagem dele não é só um sim ou um não a um cartão. Pergunta-lhe se aprova, ou ele carrega no cartão.';
  }
  if (!approve && !reject) {
    return 'Recusado: a mensagem dele não diz que aprova nem que recusa. Pergunta-lhe, ou ele carrega no cartão.';
  }
  const matches = naming.length
    ? cardWords.filter((card) => naming.every((token) => card.words.has(token)))
    : cardWords;
  if (matches.length !== 1) {
    return 'Recusado: há mais do que um cartão por decidir e a mensagem dele não diz qual. Pergunta-lhe qual, ou ele carrega no cartão.';
  }
  return { decision: reject ? 'reject' : 'approve', id: matches[0].id };
}
