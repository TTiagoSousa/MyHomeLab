import { PrismaService } from 'src/prisma/prisma.service';
import {
  TodoList,
  TodoSyncGroup,
  TodoSyncLink,
  TodoSyncScope,
} from 'src/generated/prisma/client/client';
import { LIST_PATH_SEPARATOR, listPath } from 'src/todo/helpers/listPath';
import type { GroupAccount } from './reconcileGroup';
import { bridgeName, listKey } from './syncListName';

/** O nome e a mãe de uma lista daqui com um nome completo ("Servidores / Rede" → "Rede" em "Servidores"). */
function localTarget(name: string, list: TodoList, locals: TodoList[]) {
  const cut = name.indexOf(LIST_PATH_SEPARATOR);
  const hasChildren = locals.some((item) => item.parentId === list.id);
  if (cut > 0 && !hasChildren) {
    const parentName = name.slice(0, cut).trim();
    const childName = name.slice(cut + LIST_PATH_SEPARATOR.length).trim();
    const parent = locals.find(
      (item) =>
        !item.hidden &&
        !item.parentId &&
        item.id !== list.id &&
        listKey(item.name) === listKey(parentName),
    );
    if (parent && childName) return { name: childName, parentId: parent.id };
  }
  return { name, parentId: null };
}

/**
 * Uma lista ligada que mudou de nome (cá, lá, ou a mãe de uma sub-lista) continua a mesma:
 * muda-se o nome nos outros sítios em vez de criar uma lista nova. Sem isto, o nome novo
 * não batia com nenhuma lista do outro lado e a volta criava lá outra, recomeçava o par e
 * voltava a criar a antiga cá — ficavam as duas, dos dois lados. O nome guardado no par
 * (`remoteListName`) é o da última volta: se o de lá mudou, foi mudado lá (e ganha); se
 * não, e o daqui é outro, foi mudado cá.
 */
export async function renameLinkedLists(
  prisma: PrismaService,
  group: TodoSyncGroup,
  accounts: GroupAccount[],
  locals: TodoList[],
  problems: string[],
): Promise<void> {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const links = await prisma.todoSyncLink.findMany({
    where: { groupId: group.id, accountId: { in: [...accountById.keys()] } },
  });
  const linksByList = new Map<string, TodoSyncLink[]>();
  for (const link of links)
    linksByList.set(link.listId, [
      ...(linksByList.get(link.listId) ?? []),
      link,
    ]);

  for (const [listId, listLinks] of linksByList) {
    const local = locals.find((list) => list.id === listId);
    if (!local) continue;
    const pairs = listLinks.flatMap((link) => {
      const account = accountById.get(link.accountId);
      const remote = account?.lists.find(
        (list) => list.id === link.remoteListId,
      );
      return account && remote ? [{ link, account, remote }] : [];
    });
    if (!pairs.length) continue;

    const visible = locals.filter((list) => !list.hidden);
    const renamedThere = pairs.find(
      (pair) =>
        listKey(pair.remote.title) !== listKey(pair.link.remoteListName),
    );
    const name = renamedThere
      ? renamedThere.remote.title.trim()
      : group.includeLocal
        ? listPath(local, visible)
        : pairs.find(
            (pair) =>
              bridgeName(group.id, pair.link.remoteListName) === local.name,
          )?.link.remoteListName;
    if (!name) continue;
    const previous = new Set(
      pairs
        .map((pair) => pair.link.remoteListName)
        .filter((old) => listKey(old) !== listKey(name))
        .map(listKey),
    );
    if (!previous.size && !renamedThere) continue;

    // A lista daqui (ou a ponte escondida) passa a ter o nome novo.
    const target = group.includeLocal
      ? localTarget(name, local, locals)
      : { name: bridgeName(group.id, name), parentId: local.parentId };
    const localChanges = group.includeLocal
      ? listKey(listPath(local, visible)) !== listKey(name)
      : local.name !== target.name;
    if (localChanges) {
      const taken = locals.some(
        (list) =>
          list.id !== local.id && listKey(list.name) === listKey(target.name),
      );
      if (taken) {
        problems.push(
          `«${name}»: já há outra lista com este nome — muda o nome de uma delas.`,
        );
        continue;
      }
      Object.assign(
        local,
        await prisma.todoList.update({
          where: { id: local.id },
          data: { name: target.name, parentId: target.parentId },
        }),
      );
    }

    // As listas de lá que ainda têm o nome antigo.
    for (const pair of pairs) {
      if (listKey(pair.remote.title) !== listKey(name)) {
        try {
          await pair.account.remote.renameList(pair.remote.id, name);
          pair.remote.title = name;
        } catch (error) {
          problems.push(
            `«${name}» em ${pair.account.label}: ${error instanceof Error ? error.message : String(error)}`,
          );
          continue;
        }
      }
      if (pair.link.remoteListName !== name) {
        await prisma.todoSyncLink.update({
          where: { id: pair.link.id },
          data: { remoteListName: name },
        });
        pair.link.remoteListName = name;
      }
    }

    // Em "Só estas listas", o nome escolhido acompanha a lista.
    if (group.scope === TodoSyncScope.LISTS) {
      const listNames = group.listNames.map((old) =>
        previous.has(listKey(old)) ? name : old,
      );
      if (listNames.some((value, index) => value !== group.listNames[index])) {
        const unique = [
          ...new Map(
            listNames.map((value) => [listKey(value), value]),
          ).values(),
        ];
        await prisma.todoSyncGroup.update({
          where: { id: group.id },
          data: { listNames: unique },
        });
        group.listNames = unique;
      }
    }
  }
}
