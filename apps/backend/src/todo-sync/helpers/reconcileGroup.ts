import { PrismaService } from 'src/prisma/prisma.service';
import {
  TodoSyncGroup,
  TodoSyncScope,
} from 'src/generated/prisma/client/client';
import { RemoteTaskList, TaskRemote } from '../remote/taskRemote';
import { LIST_PATH_SEPARATOR, listPath } from 'src/todo/helpers/listPath';
import { bridgeName, listKey } from './syncListName';
import { renameLinkedLists } from './renameLinkedLists';

/** Uma conta do grupo (um email do Google, um Nextcloud), com as listas que tem lá. */
export interface GroupAccount {
  id: string;
  /** Como aparece nos avisos: o email, ou o utilizador e o Nextcloud. */
  label: string;
  remote: TaskRemote;
  lists: RemoteTaskList[];
}

const key = listKey;

export { bridgeName };

/** Os nomes das listas que o grupo sincroniza (sem repetir maiúsculas/minúsculas). */
export function groupListNames(
  group: Pick<TodoSyncGroup, 'scope' | 'listNames'>,
  localNames: string[],
  accounts: GroupAccount[],
): string[] {
  const all =
    group.scope === TodoSyncScope.ALL
      ? [
          ...localNames,
          ...accounts.flatMap((account) =>
            account.lists.map((list) => list.title),
          ),
        ]
      : group.listNames;
  const seen = new Map<string, string>();
  for (const name of all) {
    // Inteiro: cortado, um nome comprido de lá não batia com a lista e criava-se outra.
    const clean = name.trim();
    if (clean && !seen.has(key(clean))) seen.set(key(clean), clean);
  }
  return [...seen.values()];
}

/**
 * Faz as ligações de um grupo a partir das contas e do que sincroniza: cada lista, pelo
 * nome, fica ligada nas Tarefas e em cada conta (criada onde faltar). Uma sub-lista vai
 * pelo nome completo ("Servidores / Serviços em baixo"): lá fora as listas são soltas, e
 * uma lista de lá com esse nome volta cá como sub-lista da que tem o nome da frente. Sem o servidor no
 * grupo, as Tarefas não entram: as contas ligam-se por uma lista escondida, só deste
 * grupo, que não aparece em lado nenhum. As ligações que já não fazem parte saem (as
 * tarefas ficam). O que não dá para ligar porque já está noutro grupo com a mesma conta
 * volta como aviso.
 */
export async function reconcileGroup(
  prisma: PrismaService,
  group: TodoSyncGroup,
  accounts: GroupAccount[],
  /** As contas que não se conseguiram ler agora: as ligações delas ficam como estão. */
  unreachable: string[] = [],
): Promise<string[]> {
  const problems: string[] = [];
  const locals = await prisma.todoList.findMany({
    where: { userId: group.userId },
  });
  await renameLinkedLists(prisma, group, accounts, locals, problems);
  const visible = locals.filter((list) => !list.hidden);
  const pathOf = (list: (typeof locals)[number]) => listPath(list, visible);
  const names = groupListNames(
    group,
    group.scope === TodoSyncScope.ALL && group.includeLocal
      ? visible.map(pathOf)
      : [],
    accounts,
  );
  const wanted = new Set<string>();
  const localFor = (name: string) =>
    group.includeLocal
      ? visible.find((list) => key(pathOf(list)) === key(name))
      : locals.find(
          (list) =>
            list.name === bridgeName(group.id, name) ||
            // As pontes de antes, com o nome cortado a 120 caracteres.
            list.name === bridgeName(group.id, name).slice(0, 120),
        );
  // "Servidores / Serviços em baixo" vinda de lá: sub-lista de "Servidores", se existir e o
  // nome da sub-lista estiver livre; senão, uma lista solta com o nome inteiro.
  const localData = (name: string) => {
    const cut = name.indexOf(LIST_PATH_SEPARATOR);
    if (cut > 0) {
      const parentName = name.slice(0, cut).trim();
      const childName = name.slice(cut + LIST_PATH_SEPARATOR.length).trim();
      const parent = visible.find(
        (list) => !list.parentId && key(list.name) === key(parentName),
      );
      const taken = visible.some((list) => key(list.name) === key(childName));
      if (parent && childName && !taken) {
        return { userId: group.userId, name: childName, parentId: parent.id };
      }
    }
    return { userId: group.userId, name };
  };

  // As principais primeiro: uma sub-lista que vem de lá encontra a mãe já criada.
  const ordered = [...names].sort(
    (a, b) =>
      Number(a.includes(LIST_PATH_SEPARATOR)) -
      Number(b.includes(LIST_PATH_SEPARATOR)),
  );
  for (const name of ordered) {
    let local = localFor(name);
    for (const account of accounts) {
      const existing = local
        ? await prisma.todoSyncLink.findFirst({
            where: { accountId: account.id, listId: local.id },
          })
        : null;
      if (existing && existing.groupId !== group.id) {
        problems.push(`«${name}» de ${account.label} já está noutro grupo`);
        continue;
      }
      let remote = account.lists.find((list) => key(list.title) === key(name));
      if (remote) {
        const taken = await prisma.todoSyncLink.findFirst({
          where: { accountId: account.id, remoteListId: remote.id },
        });
        if (taken && taken.groupId !== group.id) {
          problems.push(`«${name}» de ${account.label} já está noutro grupo`);
          continue;
        }
      }
      if (!local) {
        local = await prisma.todoList.create({
          data: group.includeLocal
            ? localData(name)
            : {
                userId: group.userId,
                name: bridgeName(group.id, name),
                hidden: true,
              },
        });
        locals.push(local);
        if (!local.hidden) visible.push(local);
      }
      if (!remote) {
        remote = await account.remote.createList(name);
        account.lists.push(remote);
      }
      // A lista de lá mudou (apagada lá e criada outra vez, ou outra com este nome):
      // o par passa para ela e recomeça (a primeira volta junta pelo título).
      if (existing && existing.remoteListId !== remote.id) {
        const other = await prisma.todoSyncLink.findFirst({
          where: { accountId: account.id, remoteListId: remote.id },
        });
        if (!other) {
          await prisma.todoSyncItem.deleteMany({
            where: { linkId: existing.id },
          });
          await prisma.todoSyncLink.update({
            where: { id: existing.id },
            data: {
              remoteListId: remote.id,
              remoteListName: remote.title,
              lastSyncAt: null,
              lastError: null,
            },
          });
        }
      }
      const link =
        existing ??
        (await prisma.todoSyncLink.findFirst({
          where: { accountId: account.id, remoteListId: remote.id },
        })) ??
        (await prisma.todoSyncLink.create({
          data: {
            userId: group.userId,
            groupId: group.id,
            listId: local.id,
            accountId: account.id,
            remoteListId: remote.id,
            remoteListName: remote.title,
          },
        }));
      wanted.add(link.id);
    }
  }

  await prisma.todoSyncLink.deleteMany({
    where: {
      groupId: group.id,
      id: { notIn: [...wanted] },
      accountId: { notIn: unreachable },
    },
  });
  // As listas escondidas deste grupo que já não ligam nada saem (são só a ponte).
  await prisma.todoList.deleteMany({
    where: {
      userId: group.userId,
      hidden: true,
      name: { startsWith: `__sync:${group.id}:` },
      syncLinks: { none: {} },
    },
  });
  return problems;
}
