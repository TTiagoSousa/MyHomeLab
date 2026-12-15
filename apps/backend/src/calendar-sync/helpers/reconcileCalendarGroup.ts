import { PrismaService } from 'src/prisma/prisma.service';
import {
  Calendar,
  CalendarSyncGroup,
  TodoSyncScope,
} from 'src/generated/prisma/client/client';
import { LIST_PATH_SEPARATOR, listPath } from 'src/todo/helpers/listPath';
import { listKey as key } from 'src/todo-sync/helpers/syncListName';
import { EventRemote, RemoteCalendar } from '../remote/eventRemote';

/** Uma conta do grupo, com os calendários que tem lá. */
export interface CalendarGroupAccount {
  id: string;
  label: string;
  remote: EventRemote;
  calendars: RemoteCalendar[];
}

/** Os nomes dos calendários que o grupo sincroniza (sem repetir maiúsculas/minúsculas). */
export function groupCalendarNames(
  group: Pick<CalendarSyncGroup, 'scope' | 'listNames'>,
  localNames: string[],
  accounts: CalendarGroupAccount[],
): string[] {
  const all =
    group.scope === TodoSyncScope.ALL
      ? [
          ...localNames,
          ...accounts.flatMap((account) =>
            account.calendars.map((calendar) => calendar.title),
          ),
        ]
      : group.listNames;
  const seen = new Map<string, string>();
  for (const name of all) {
    const clean = name.trim();
    if (clean && !seen.has(key(clean))) seen.set(key(clean), clean);
  }
  return [...seen.values()];
}

/** O nome e a mãe de um calendário daqui a partir de um nome completo ("Casa / Lixo"). */
function localData(name: string, visible: Calendar[], selfId?: string) {
  const cut = name.indexOf(LIST_PATH_SEPARATOR);
  if (cut > 0) {
    const parentName = name.slice(0, cut).trim();
    const childName = name.slice(cut + LIST_PATH_SEPARATOR.length).trim();
    const parent = visible.find(
      (calendar) =>
        !calendar.parentId &&
        calendar.id !== selfId &&
        key(calendar.name) === key(parentName),
    );
    const taken = visible.some(
      (calendar) =>
        calendar.id !== selfId && key(calendar.name) === key(childName),
    );
    if (parent && childName && !taken)
      return { name: childName.slice(0, 60), parentId: parent.id };
  }
  return { name: name.slice(0, 60), parentId: null };
}

/**
 * A cor do calendário: a daqui manda; sem cor cá, fica a de lá.
 */
async function syncCalendarColor(
  prisma: PrismaService,
  local: Calendar,
  theirs: RemoteCalendar,
  account: CalendarGroupAccount,
  problems: string[],
) {
  if (!local.color && theirs.color) {
    await prisma.calendar.update({
      where: { id: local.id },
      data: { color: theirs.color },
    });
    local.color = theirs.color;
    return;
  }
  if (
    !local.color ||
    !/^#[0-9a-f]{6}$/i.test(local.color) ||
    local.color.toLowerCase() === theirs.color?.toLowerCase()
  )
    return;
  try {
    await account.remote.setCalendarColor(theirs.id, local.color);
    theirs.color = local.color;
  } catch (error) {
    problems.push(
      `cor de «${local.name}» em ${account.label}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Faz as ligações de um grupo: cada calendário, pelo nome, fica ligado cá e em cada conta
 * (criado onde faltar). Um calendário ligado que mudou de nome (cá ou lá) continua o mesmo:
 * muda-se o nome do outro lado em vez de criar outro. As ligações que já não fazem parte
 * saem (os eventos ficam). Devolve os avisos (ex.: já ligado noutro grupo).
 */
export async function reconcileCalendarGroup(
  prisma: PrismaService,
  group: CalendarSyncGroup,
  accounts: CalendarGroupAccount[],
  unreachable: string[] = [],
): Promise<string[]> {
  const problems: string[] = [];
  // As subscrições (só leitura) não entram na sincronização.
  const locals = await prisma.calendar.findMany({
    where: { userId: group.userId, sourceUrl: null },
  });
  const pathOf = (calendar: Calendar) => listPath(calendar, locals);

  // ── Os nomes que mudaram desde a última volta ──
  const links = await prisma.calendarSyncLink.findMany({
    where: { groupId: group.id, accountId: { in: accounts.map((a) => a.id) } },
  });
  for (const link of links) {
    const account = accounts.find((item) => item.id === link.accountId);
    const theirs = account?.calendars.find(
      (item) => item.id === link.remoteListId,
    );
    const ours = locals.find((item) => item.id === link.calendarId);
    if (!account || !theirs || !ours) continue;
    try {
      if (key(theirs.title) !== key(link.remoteListName)) {
        const data = localData(theirs.title.trim(), locals, ours.id);
        if (
          !locals.some(
            (item) => item.id !== ours.id && key(item.name) === key(data.name),
          )
        ) {
          await prisma.calendar.update({ where: { id: ours.id }, data });
          Object.assign(ours, data);
        }
        await prisma.calendarSyncLink.update({
          where: { id: link.id },
          data: { remoteListName: theirs.title },
        });
      } else if (key(pathOf(ours)) !== key(link.remoteListName)) {
        await account.remote.renameCalendar(theirs.id, pathOf(ours));
        theirs.title = pathOf(ours);
        await prisma.calendarSyncLink.update({
          where: { id: link.id },
          data: { remoteListName: theirs.title },
        });
      }
    } catch (error) {
      problems.push(
        `«${ours.name}» de ${account.label}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const names = groupCalendarNames(
    group,
    group.scope === TodoSyncScope.ALL ? locals.map(pathOf) : [],
    accounts,
  );
  const ordered = [...names].sort(
    (a, b) =>
      Number(a.includes(LIST_PATH_SEPARATOR)) -
      Number(b.includes(LIST_PATH_SEPARATOR)),
  );
  const wanted = new Set<string>();
  for (const name of ordered) {
    let local = locals.find((calendar) => key(pathOf(calendar)) === key(name));
    for (const account of accounts) {
      const existing = local
        ? await prisma.calendarSyncLink.findFirst({
            where: { accountId: account.id, calendarId: local.id },
          })
        : null;
      if (existing && existing.groupId !== group.id) {
        problems.push(`«${name}» de ${account.label} já está noutro grupo`);
        continue;
      }
      let theirs =
        (existing &&
          account.calendars.find(
            (item) => item.id === existing.remoteListId,
          )) ||
        account.calendars.find((item) => key(item.title) === key(name));
      if (theirs && !existing) {
        const taken = await prisma.calendarSyncLink.findFirst({
          where: { accountId: account.id, remoteListId: theirs.id },
        });
        if (taken && taken.groupId !== group.id) {
          problems.push(`«${name}» de ${account.label} já está noutro grupo`);
          continue;
        }
      }
      if (!local) {
        local = await prisma.calendar.create({
          data: {
            userId: group.userId,
            ...localData(name, locals),
            color: theirs?.color ?? null,
            position: locals.length,
          },
        });
        locals.push(local);
      }
      if (!theirs) {
        theirs = await account.remote.createCalendar(name, local.color);
        account.calendars.push(theirs);
      }
      if (existing && existing.remoteListId !== theirs.id) {
        await prisma.calendarSyncItem.deleteMany({
          where: { linkId: existing.id },
        });
        await prisma.calendarSyncLink.update({
          where: { id: existing.id },
          data: {
            remoteListId: theirs.id,
            remoteListName: theirs.title,
            lastSyncAt: null,
            lastError: null,
          },
        });
      }
      const link =
        existing ??
        (await prisma.calendarSyncLink.findFirst({
          where: { accountId: account.id, remoteListId: theirs.id },
        })) ??
        (await prisma.calendarSyncLink.create({
          data: {
            userId: group.userId,
            groupId: group.id,
            calendarId: local.id,
            accountId: account.id,
            remoteListId: theirs.id,
            remoteListName: theirs.title,
          },
        }));
      wanted.add(link.id);
      await syncCalendarColor(prisma, local, theirs, account, problems);
    }
  }

  await prisma.calendarSyncLink.deleteMany({
    where: {
      groupId: group.id,
      id: { notIn: [...wanted] },
      accountId: { notIn: unreachable },
    },
  });
  return problems;
}
