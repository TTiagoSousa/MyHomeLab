/** O nome de uma lista para comparar: sem espaços à volta nem maiúsculas. */
export const listKey = (name: string) => name.trim().toLowerCase();

/**
 * O nome interno da lista escondida que liga as contas de um grupo sem o servidor. Vai
 * inteiro: cortado a 120 caracteres, dois nomes compridos com o mesmo começo davam a
 * mesma ponte.
 */
export const bridgeName = (groupId: string, name: string) =>
  `__sync:${groupId}:${listKey(name)}`;
