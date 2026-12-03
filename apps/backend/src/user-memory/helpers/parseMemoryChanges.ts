import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';

export const MEMORY_TEXT_MAX = 240;
export const MEMORY_MAX = 80;
const ADD_MAX = 5;

/** De onde vem uma memória aprendida: ele disse-o, ou é uma dedução do que se repete. */
export type LearnedSource = 'said' | 'inferred';

export interface MemoryChanges {
  add: { kind: MemoryKind; text: string; source: LearnedSource }[];
  update: {
    id: string;
    kind?: MemoryKind;
    text: string;
    source?: LearnedSource;
  }[];
  remove: string[];
}

const EMPTY: MemoryChanges = { add: [], update: [], remove: [] };

const kindOf = (value: unknown): MemoryKind | undefined =>
  value === 'STYLE'
    ? MemoryKind.STYLE
    : value === 'ABOUT'
      ? MemoryKind.ABOUT
      : undefined;

const sourceOf = (value: unknown): LearnedSource | undefined =>
  value === 'said' || value === 'inferred' ? value : undefined;

const cleanText = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, MEMORY_TEXT_MAX)
    : '';

// Passwords, chaves e afins nunca ficam na memória, mesmo que o modelo as tente guardar.
const SECRET =
  /(password|palavra-passe|senha|token|api[ _-]?key|chave (da )?api|sk-[a-z0-9]|ghp_|iban|\b\d{9,}\b)/i;

/**
 * O que o modelo devolveu ({ add, update, remove }), limpo: só ids que existem, sem
 * repetidos nem segredos, e sem passar o máximo de memórias. As que ele escreveu
 * (source "user") não se apagam nem se mudam sozinhas. Sem `allowAdd` (a arrumação),
 * só se junta e tira.
 */
export function parseMemoryChanges(
  text: string,
  current: Pick<UserMemory, 'id' | 'text' | 'source'>[],
  allowAdd = true,
): MemoryChanges {
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  if (!json) return EMPTY;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return EMPTY;
  }
  const byId = new Map(current.map((item) => [item.id, item]));
  const known = new Set(current.map((item) => item.text.toLowerCase()));
  const learned = (id: string) =>
    Boolean(byId.get(id) && byId.get(id)!.source !== 'user');

  const remove = [
    ...new Set(
      (Array.isArray(raw.remove) ? raw.remove : []).filter(
        (id): id is string => typeof id === 'string' && learned(id),
      ),
    ),
  ];
  const removed = new Set(remove);

  const update: MemoryChanges['update'] = [];
  for (const item of Array.isArray(raw.update) ? raw.update : []) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const id = typeof entry.id === 'string' ? entry.id : '';
    const textValue = cleanText(entry.text);
    const before = byId.get(id);
    if (!before || !learned(id) || removed.has(id)) continue;
    if (!textValue || SECRET.test(textValue)) continue;
    const source = sourceOf(entry.how);
    const changedSource = source !== undefined && source !== before.source;
    if (textValue === before.text && !changedSource) continue;
    update.push({ id, kind: kindOf(entry.kind), text: textValue, source });
  }

  if (!allowAdd) return { add: [], update, remove };

  const room = Math.max(0, MEMORY_MAX - (current.length - remove.length));
  const add: MemoryChanges['add'] = [];
  for (const item of Array.isArray(raw.add) ? raw.add : []) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const textValue = cleanText(entry.text);
    if (!textValue || SECRET.test(textValue)) continue;
    if (known.has(textValue.toLowerCase())) continue;
    known.add(textValue.toLowerCase());
    add.push({
      kind: kindOf(entry.kind) ?? MemoryKind.ABOUT,
      text: textValue,
      source: sourceOf(entry.how) ?? 'said',
    });
  }

  return { add: add.slice(0, Math.min(ADD_MAX, room)), update, remove };
}
