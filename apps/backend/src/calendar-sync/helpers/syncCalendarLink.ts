import { PrismaService } from 'src/prisma/prisma.service';
import { CalendarSyncLink } from 'src/generated/prisma/client/client';
import { EventRemote, RemoteEvent } from '../remote/eventRemote';
import {
  applyOverrides,
  eventToRemote,
  remoteToEvent,
  sameEvent,
} from './eventFields';

/**
 * Depois de escrever lá: o que só lá se sabe (o link da videochamada, o organizador) fica
 * cá, e os pedidos de uma vez (Meet, avisar convidados) apagam-se — sem mexer no
 * `updatedAt`, senão a volta seguinte via isto como uma mudança feita cá.
 */
async function afterWrite(
  prisma: PrismaService,
  eventId: string,
  saved: RemoteEvent,
) {
  await prisma.$executeRaw`UPDATE "CalendarEvent" SET "conferenceUrl" = ${saved.conferenceUrl}, "organizer" = ${saved.organizer}, "meetRequested" = false, "notifyGuests" = false WHERE "id" = ${eventId}`;
}

export interface CalendarSyncCounts {
  created: number;
  updated: number;
  deleted: number;
}

/**
 * Uma volta de sincronização de um calendário daqui com o seu calendário lá, nos dois
 * sentidos. Quem mudou desde a última volta vê-se pelas datas guardadas em cada par; se
 * mudaram os dois lados, ganha a alteração mais recente. Apagar de um lado apaga do outro.
 */
export async function syncCalendarLink(
  prisma: PrismaService,
  link: CalendarSyncLink,
  remote: EventRemote,
  events?: RemoteEvent[],
): Promise<CalendarSyncCounts> {
  const counts: CalendarSyncCounts = { created: 0, updated: 0, deleted: 0 };
  const there = events ?? (await remote.listEvents(link.remoteListId));
  const remoteById = new Map(there.map((event) => [event.id, event]));
  const items = await prisma.calendarSyncItem.findMany({
    where: { linkId: link.id },
    include: { event: { include: { overrides: true } } },
  });

  for (const item of items) {
    const theirs = remoteById.get(item.remoteId);
    const ours = item.event;
    if (!ours || ours.calendarId !== link.calendarId) {
      if (theirs) await remote.deleteEvent(link.remoteListId, item.remoteId);
      remoteById.delete(item.remoteId);
      await prisma.calendarSyncItem.delete({ where: { id: item.id } });
      counts.deleted++;
      continue;
    }
    if (!theirs) {
      await prisma.calendarEvent.deleteMany({ where: { id: ours.id } });
      await prisma.calendarSyncItem.deleteMany({ where: { id: item.id } });
      counts.deleted++;
      continue;
    }
    const changedHere = ours.updatedAt > item.localUpdatedAt;
    const changedThere = theirs.updated > item.remoteUpdatedAt;
    if (!changedHere && !changedThere) continue;
    const hereWins =
      changedHere && (!changedThere || ours.updatedAt >= theirs.updated);
    if (hereWins) {
      const saved = await remote.patchEvent(
        link.remoteListId,
        theirs.id,
        eventToRemote(ours),
      );
      await afterWrite(prisma, ours.id, saved);
      await prisma.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          localUpdatedAt: ours.updatedAt,
          remoteUpdatedAt: saved.updated,
        },
      });
    } else {
      const saved = await prisma.calendarEvent.update({
        where: { id: ours.id },
        data: remoteToEvent(theirs),
      });
      await applyOverrides(prisma, saved, theirs.overrides);
      await prisma.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          localUpdatedAt: saved.updatedAt,
          remoteUpdatedAt: theirs.updated,
        },
      });
    }
    counts.updated++;
  }

  const paired = await prisma.calendarSyncItem.findMany({
    where: { linkId: link.id },
  });
  const pairedEvents = new Set(
    paired.flatMap((item) => (item.eventId ? [item.eventId] : [])),
  );
  const pairedRemote = new Set(paired.map((item) => item.remoteId));
  const localNew = (
    await prisma.calendarEvent.findMany({
      where: { calendarId: link.calendarId, seriesId: null },
      include: { overrides: true },
      orderBy: { createdAt: 'asc' },
    })
  ).filter((event) => !pairedEvents.has(event.id));
  const remoteNew = [...remoteById.values()].filter(
    (event) => !pairedRemote.has(event.id),
  );

  // Na primeira volta, o mesmo evento pode já existir dos dois lados: junta-os.
  if (!link.lastSyncAt) {
    for (const event of [...localNew]) {
      const match = remoteNew.find((theirs) => sameEvent(event, theirs));
      if (!match) continue;
      await prisma.calendarSyncItem.create({
        data: {
          linkId: link.id,
          eventId: event.id,
          remoteId: match.id,
          localUpdatedAt: event.updatedAt,
          remoteUpdatedAt: match.updated,
        },
      });
      localNew.splice(localNew.indexOf(event), 1);
      remoteNew.splice(remoteNew.indexOf(match), 1);
    }
  }

  for (const event of localNew) {
    const saved = await remote.insertEvent(
      link.remoteListId,
      eventToRemote(event),
    );
    await afterWrite(prisma, event.id, saved);
    await prisma.calendarSyncItem.create({
      data: {
        linkId: link.id,
        eventId: event.id,
        remoteId: saved.id,
        localUpdatedAt: event.updatedAt,
        remoteUpdatedAt: saved.updated,
      },
    });
    counts.created++;
  }

  for (const theirs of remoteNew) {
    const created = await prisma.calendarEvent.create({
      data: {
        userId: link.userId,
        calendarId: link.calendarId,
        ...remoteToEvent(theirs),
      },
    });
    await applyOverrides(prisma, created, theirs.overrides);
    await prisma.calendarSyncItem.create({
      data: {
        linkId: link.id,
        eventId: created.id,
        remoteId: theirs.id,
        localUpdatedAt: created.updatedAt,
        remoteUpdatedAt: theirs.updated,
      },
    });
    counts.created++;
  }
  return counts;
}
