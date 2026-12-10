import { words } from './approvalIntent';

/** "faz", "podes", "avança"…: palavras de seguir em frente. */
const GO = new Set([
  'faz',
  'fazer',
  'faca',
  'podes',
  'pode',
  'aprovo',
  'avanca',
  'avancar',
  'continua',
  'continuar',
  'segue',
  'executa',
  'do',
  'go',
  'hazlo',
  'haz',
]);

/** "tudo", "todos": o plano inteiro. */
const EVERYTHING = new Set([
  'tudo',
  'todos',
  'todas',
  'everything',
  'all',
  'todo',
]);

/** "mas", "só", "antes": um sim com condições não é um "faz tudo". */
const CONDITION = new Set([
  'mas',
  'so',
  'antes',
  'depois',
  'quando',
  'primeiro',
  'se',
  'exceto',
  'menos',
  'but',
  'only',
  'except',
  'pero',
  'solo',
]);

/** "sem perguntar", "não perguntes", "escusas de aprovação". */
const NO_ASKING =
  /\b(sem (me )?(perguntar|pedir|aprovac|cartoes|cartao)|nao (me )?(perguntes|perguntar|peca|pecas|precisas de (perguntar|pedir|aprovac))|escusas de (perguntar|pedir|aprovac)|without asking|dont ask|sin preguntar)/;

/** Até onde vai o pedido: uma mensagem curta, não uma conversa com um "tudo" no meio. */
const MAX_LENGTH = 200;

/**
 * Ele deu carta branca nesta conversa ("faz tudo", "podes fazer tudo", "escusas de
 * aprovação", "sem perguntar")? Só a mensagem dele conta, curta e sem condições.
 */
export function trustIntent(message: string | undefined): boolean {
  const text = (message ?? '').trim();
  if (!text || text.length > MAX_LENGTH) return false;
  const tokens = words(text);
  if (tokens.some((token) => CONDITION.has(token))) return false;
  const flat = tokens.join(' ');
  if (NO_ASKING.test(flat)) return true;
  return (
    tokens.some((token) => GO.has(token)) &&
    tokens.some((token) => EVERYTHING.has(token))
  );
}
