/** O separador entre a lista e a sub-lista onde as listas não têm sub-listas (Google, Nextcloud). */
export const LIST_PATH_SEPARATOR = ' / ';

type PathList = { id: string; name: string; parentId: string | null };

/**
 * O nome completo de uma lista: "Servidores / Serviços em baixo" para uma sub-lista, só o
 * nome para uma lista principal. É assim que a sub-lista aparece no Google Tasks e no
 * Nextcloud, que só têm listas soltas.
 */
export function listPath(list: PathList, all: PathList[]): string {
  const parent = list.parentId
    ? all.find((item) => item.id === list.parentId)
    : undefined;
  return parent
    ? `${parent.name}${LIST_PATH_SEPARATOR}${list.name}`
    : list.name;
}
