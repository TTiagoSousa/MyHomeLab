import { Logger } from '@nestjs/common';

/** Uma lista que pode ter ficado cortada no limite de páginas (`truncated: true`). */
export type MaybeTruncated<T> = T[] & { truncated?: boolean };

const logger = new Logger('AppLists');

/**
 * Marca a lista como cortada e deixa o aviso no registo: com muitos resultados, os
 * clientes (Plane, Forgejo, Paperless, solidtime) param num limite de páginas e antes
 * devolviam só os primeiros sem ninguém saber que faltavam os outros.
 */
export function truncatedList<T>(
  items: T[],
  app: string,
  what: string,
): MaybeTruncated<T> {
  const list = items as MaybeTruncated<T>;
  Object.defineProperty(list, 'truncated', { value: true, enumerable: false });
  logger.warn(
    `${app}: a lista de ${what} foi cortada em ${items.length} (limite de páginas).`,
  );
  return list;
}
