/** Um cartão por decidir: o id e o texto que o descreve (para ele o nomear). */
export interface PendingCard {
  id: string;
  text: string;
}

export interface ApprovalIntent {
  decision: 'approve' | 'reject';
  /** Os cartões que a mensagem decide: um, ou todos ("aprovo os dois", "aprovo tudo"). */
  ids: string[];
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
  'avancar',
  'continua',
  'continuar',
  'prossegue',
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
  'cartoes',
  'card',
  'cards',
  'tarjeta',
  'email',
  'novo',
  'nova',
  'novos',
  'novas',
  'ultimo',
  'ultima',
  'da',
  'do',
  'de',
  'das',
  'dos',
  'na',
  'que',
  'aberto',
  'pedido',
  'comando',
  'fazer',
  'em',
  'frente',
]);

/** Decidem todos os cartões abertos de uma vez. */
const ALL = new Set([
  'todos',
  'todas',
  'tudo',
  'ambos',
  'ambas',
  'dois',
  'duas',
  'tres',
  'all',
  'both',
  'everything',
  'todo',
]);

/** Um "sim" com condições ("sim, mas…", "só depois de…") não é um sim. */
const CONDITION = new Set([
  'mas',
  'antes',
  'depois',
  'so',
  'quando',
  'primeiro',
  'se',
  'but',
  'only',
  'after',
  'before',
  'if',
  'pero',
  'solo',
]);

/**
 * As palavras de um cartão, com as que ele usaria para o nomear: o id, o texto e a raiz
 * de cada palavra ("formatação" e "formatar" dão "forma"), para "aprova o da formatação"
 * achar o cartão do mkfs que diz porquê.
 */
const STEM = 5;
const stem = (word: string) =>
  word.length > STEM ? word.slice(0, STEM) : word;

function cardMatches(card: Set<string>, token: string): boolean {
  return card.has(token) || card.has(stem(token));
}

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
  const cardWords = cards.map((card) => {
    const text = words(card.text);
    return {
      id: card.id,
      words: new Set([card.id.toLowerCase(), ...text, ...text.map(stem)]),
    };
  });
  const naming: string[] = [];
  let approve = false;
  let reject = false;
  let all = false;
  let condition = false;
  for (const token of tokens) {
    if (REJECT.has(token)) reject = true;
    else if (CONDITION.has(token)) condition = true;
    else if (APPROVE.has(token)) approve = true;
    else if (ALL.has(token)) all = true;
    else if (FILLER.has(token)) continue;
    else if (cardWords.some((card) => cardMatches(card.words, token)))
      naming.push(token);
    else
      return 'Recusado: a mensagem dele não é só um sim ou um não a um cartão. Pergunta-lhe se aprova, ou ele carrega no cartão.';
  }
  if (!approve && !reject) {
    return 'Recusado: a mensagem dele não diz que aprova nem que recusa. Pergunta-lhe, ou ele carrega no cartão.';
  }
  if (condition && !reject) {
    return 'Recusado: a mensagem dele põe condições ("mas", "só", "depois"…). Faz primeiro o que ele pede e pergunta outra vez, ou ele carrega no cartão.';
  }
  const decision = reject ? 'reject' : 'approve';
  if (all && !naming.length) {
    return { decision, ids: cardWords.map((card) => card.id) };
  }
  const matches = naming.length
    ? cardWords.filter((card) =>
        naming.every((token) => cardMatches(card.words, token)),
      )
    : cardWords;
  if (matches.length !== 1) {
    return 'Recusado: há mais do que um cartão por decidir e a mensagem dele não diz qual. Pergunta-lhe qual (ou se aprova todos), ou ele carrega no cartão.';
  }
  return { decision, ids: [matches[0].id] };
}
