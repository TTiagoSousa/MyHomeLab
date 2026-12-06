import { Prisma } from 'src/generated/prisma/client/client';

/**
 * As partes de uma app que um workflow trata: "app" é a própria app (no Home Assistant,
 * o Core); as outras são os grupos das peças (componentGroup): no HA o sistema
 * (Supervisor, OS), os add-ons, o HACS, o firmware e as outras integrações; no
 * Nextcloud as apps dele.
 */
export const UPDATE_PARTS = [
  'app',
  'system',
  'addons',
  'hacs',
  'firmware',
  'other',
  'apps',
] as const;

/** Só as partes que existem; nenhuma escolhida é a própria app (como antes). */
export function partsOf(parts: string[]): string[] {
  const valid = parts.filter((part) =>
    (UPDATE_PARTS as readonly string[]).includes(part),
  );
  return valid.length ? valid : ['app'];
}

export function partsWhere(parts: string[]): Prisma.AppUpdateWhereInput {
  const groups = parts.filter((part) => part !== 'app');
  const or: Prisma.AppUpdateWhereInput[] = [];
  if (parts.includes('app')) or.push({ component: null });
  if (groups.length) or.push({ componentGroup: { in: groups } });
  return { OR: or };
}

export const matchesParts = (
  update: { component: string | null; componentGroup: string | null },
  parts: string[],
) =>
  update.component
    ? parts.includes(update.componentGroup ?? 'other')
    : parts.includes('app');
