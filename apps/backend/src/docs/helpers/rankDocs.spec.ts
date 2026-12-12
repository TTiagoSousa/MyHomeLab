import { DocLinkType } from 'src/generated/prisma/client/client';
import { DocMatch, indexOrder, pickDocsFor, RankedDoc } from './rankDocs';

const doc = (
  id: string,
  day: number,
  links: RankedDoc['links'] = [],
  tags: string[] = [],
) => ({ id, updatedAt: new Date(2026, 11, day), links, tags });

const agentLink = (key: string) => ({
  type: DocLinkType.AGENT,
  targetId: key,
  label: key,
});

describe('indexOrder', () => {
  it('os ligados ao agente primeiro, depois os mudados há menos tempo', () => {
    const docs = [
      doc('velho', 1),
      doc('dele', 2, [agentLink('network')]),
      doc('novo', 9),
      doc('de outro', 8, [agentLink('infra')]),
    ];
    expect(indexOrder(docs, 'network').map((item) => item.id)).toEqual([
      'dele',
      'novo',
      'de outro',
      'velho',
    ]);
    expect(indexOrder(docs).map((item) => item.id)).toEqual([
      'novo',
      'de outro',
      'dele',
      'velho',
    ]);
  });
});

describe('pickDocsFor', () => {
  const match: DocMatch = {
    agentKey: 'network',
    projects: new Set(['p1']),
    haystack: 'o adguard bloqueia o router',
    matchedLinks: new Set([DocLinkType.APP]),
    genericTags: new Set(['regras']),
  };

  it('as ligações exatas antes das parecenças por etiqueta, e com teto', () => {
    const docs = [
      doc('etiqueta', 9, [], ['router']),
      doc('app', 3, [
        { type: DocLinkType.APP, targetId: 'a1', label: 'AdGuard' },
      ]),
      doc('projeto', 2, [
        { type: DocLinkType.PROJECT, targetId: 'p1', label: 'Casa' },
      ]),
      doc('dele', 1, [agentLink('network')]),
      doc('nada', 9, [], ['regras']),
    ];
    expect(pickDocsFor(docs, match, 8).map((item) => item.id)).toEqual([
      'dele',
      'projeto',
      'app',
      'etiqueta',
    ]);
    expect(pickDocsFor(docs, match, 2).map((item) => item.id)).toEqual([
      'dele',
      'projeto',
    ]);
  });
});

describe('docMatchRank com disparo', () => {
  it('o documento ligado ao disparo que corre (ou ao modelo) vem à frente de tudo', () => {
    const match: DocMatch = {
      agentKey: 'infra',
      schedules: new Set(['s1', 'modelo']),
      projects: new Set(),
      haystack: 'entrou uma falha',
      matchedLinks: new Set(),
      genericTags: new Set(),
    };
    const scheduleLink = (id: string) => ({
      type: DocLinkType.SCHEDULE,
      targetId: id,
      label: id,
    });
    const docs = [
      doc('outro disparo', 9, [scheduleLink('s9')]),
      doc('do modelo', 1, [scheduleLink('modelo')]),
      doc('dele', 2, [agentLink('infra')]),
    ];
    expect(pickDocsFor(docs, match, 8).map((item) => item.id)).toEqual([
      'do modelo',
      'dele',
    ]);
    expect(
      pickDocsFor(docs, { ...match, schedules: undefined }, 8).map(
        (item) => item.id,
      ),
    ).toEqual(['dele']);
  });
});
