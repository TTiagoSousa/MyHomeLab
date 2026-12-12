import { DocLink, DocLinkType } from 'src/generated/prisma/client/client';
import { linkNeedles, mentions, normalizeText } from './docText';

/** O mínimo de um documento para o ordenar. */
export interface RankedDoc {
  updatedAt: Date;
  tags: string[];
  links: Pick<DocLink, 'type' | 'targetId' | 'label'>[];
}

const newestFirst = (a: RankedDoc, b: RankedDoc) =>
  b.updatedAt.getTime() - a.updatedAt.getTime();

const linkedTo = (doc: RankedDoc, agentKey: string | undefined) =>
  !!agentKey &&
  doc.links.some(
    (link) => link.type === DocLinkType.AGENT && link.targetId === agentKey,
  );

/**
 * A ordem do índice de um agente: primeiro os ligados a ele, depois os mudados há menos
 * tempo. Antes era por ordem alfabética e cortava aos 120 sem dizer: com muitos
 * documentos, os dele (e os novos) podiam ficar de fora só pelo nome.
 */
export function indexOrder<T extends RankedDoc>(
  docs: T[],
  agentKey?: string,
): T[] {
  return [...docs].sort(
    (a, b) =>
      Number(linkedTo(b, agentKey)) - Number(linkedTo(a, agentKey)) ||
      newestFirst(a, b),
  );
}

/** O que puxa um documento obrigatório (do mais certo para o menos). */
export interface DocMatch {
  agentKey?: string;
  /** O disparo que está a correr e o modelo de onde nasceu: os documentos ligados a eles leem-se sempre. */
  schedules?: Set<string>;
  /** Os projetos em que o agente trabalha. */
  projects: Set<string>;
  /** O pedido, já normalizado. */
  haystack: string;
  /** As ligações cujo nome conta quando o pedido o menciona (apps, servidores, máquinas). */
  matchedLinks: Set<DocLinkType>;
  /** As etiquetas que não dizem nada sozinhas ("regras", "servidor"…). */
  genericTags: Set<string>;
}

/**
 * Quão certo é que o documento toca no pedido: -1 ligado ao disparo que corre (ou ao modelo
 * de onde nasceu), 0 ao agente, 1 a um projeto dele, 2 o pedido menciona aquilo a que está ligado, 3 só por uma etiqueta;
 * null não toca.
 */
export function docMatchRank(doc: RankedDoc, match: DocMatch): number | null {
  if (
    doc.links.some(
      (link) =>
        link.type === DocLinkType.SCHEDULE &&
        !!match.schedules?.has(link.targetId),
    )
  )
    return -1;
  if (linkedTo(doc, match.agentKey)) return 0;
  if (
    doc.links.some(
      (link) =>
        link.type === DocLinkType.PROJECT && match.projects.has(link.targetId),
    )
  )
    return 1;
  const touches = (needles: string[]) =>
    needles
      .filter((needle) => !match.genericTags.has(needle))
      .some((needle) => mentions(match.haystack, needle));
  if (
    touches(
      doc.links
        .filter((link) => match.matchedLinks.has(link.type))
        .flatMap((link) => linkNeedles(link.label)),
    )
  )
    return 2;
  if (touches(doc.tags.filter((tag) => tag.length >= 4).map(normalizeText)))
    return 3;
  return null;
}

/**
 * Os documentos que o agente tem de ler antes de mexer, no máximo `limit`: as ligações
 * exatas primeiro, as parecenças por etiqueta por último. Sem teto, um pedido que
 * mencionasse muitas coisas obrigava a ler dezenas de documentos antes de qualquer
 * ferramenta que muda; os que ficam de fora continuam no índice.
 */
export function pickDocsFor<T extends RankedDoc>(
  docs: T[],
  match: DocMatch,
  limit: number,
): T[] {
  return docs
    .map((doc) => ({ doc, rank: docMatchRank(doc, match) }))
    .filter((entry): entry is { doc: T; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || newestFirst(a.doc, b.doc))
    .slice(0, limit)
    .map((entry) => entry.doc);
}
