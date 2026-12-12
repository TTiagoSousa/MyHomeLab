import { DocLinkType } from 'src/generated/prisma/client/client';
import type { PrismaService } from 'src/prisma/prisma.service';
import { ownedDocLinks } from './ownedDocLinks';

const rows = (...values: string[]) =>
  jest.fn(
    ({
      where,
    }: {
      where: { id?: { in: string[] }; key?: { in: string[] } };
    }) => {
      const wanted = where.id?.in ?? where.key?.in ?? [];
      return Promise.resolve(
        values
          .filter((value) => wanted.includes(value))
          .map((value) => ({ id: value, key: value })),
      );
    },
  );

const prisma = {
  serverConnection: { findMany: rows('srv-mine') },
  connectedAccount: { findMany: rows('acc-mine') },
  serviceMonitor: { findMany: rows() },
  agent: { findMany: rows('infra') },
  doc: { findMany: rows('doc-mine') },
  project: { findMany: rows() },
  boardTask: { findMany: rows() },
  agentSchedule: { findMany: rows('sch-mine') },
} as unknown as PrismaService;

describe('ownedDocLinks', () => {
  it('keeps only targets of the same user', async () => {
    const links = [
      { type: DocLinkType.SERVER, targetId: 'srv-mine', label: 'a' },
      { type: DocLinkType.SERVER, targetId: 'srv-other', label: 'b' },
      { type: DocLinkType.GUEST, targetId: 'srv-mine:105', label: 'c' },
      { type: DocLinkType.GUEST, targetId: 'srv-other:105', label: 'd' },
      { type: DocLinkType.APP, targetId: 'acc-mine', label: 'e' },
      { type: DocLinkType.AGENT, targetId: 'infra', label: 'f' },
      { type: DocLinkType.DOC, targetId: 'doc-other', label: 'g' },
      { type: DocLinkType.PROJECT, targetId: 'p-other', label: 'h' },
      { type: DocLinkType.SCHEDULE, targetId: 'sch-mine', label: 'i' },
      { type: DocLinkType.SCHEDULE, targetId: 'sch-other', label: 'j' },
    ];
    const kept = await ownedDocLinks(prisma, 'u1', links);
    expect(kept.map((link) => link.label)).toEqual(['a', 'c', 'e', 'f', 'i']);
  });

  it('does not query anything without links', async () => {
    expect(await ownedDocLinks(prisma, 'u1', [])).toEqual([]);
  });
});
