import type { TFunction } from 'i18next';
import type { HealthDayItem, HealthDayKind } from '../../api/health';

export const KIND_COLORS: Record<HealthDayKind, string> = {
  SLEEP: '#8b7cf6',
  WEIGHT: '#14b8a6',
  DOSE: '#f472b6',
  INTAKE: '#d97706',
  WATER: '#38bdf8',
  MEAL: '#84cc16',
  WORKOUT: '#f97316',
  DIARY: '#ef4444',
  FAST_START: '#a3a3a3',
  FAST_END: '#a3a3a3',
  VITAL: '#22c55e',
  APPOINTMENT: '#6366f1',
  EXAM: '#6366f1',
  VACCINE: '#6366f1',
};

const pad = (value: number) => String(value).padStart(2, '0');

export const clockOf = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const duration = (minutes: number | null) =>
  minutes == null ? '—' : `${Math.floor(minutes / 60)}h ${pad(Math.round(minutes) % 60)}m`;

export interface HealthRow {
  key: string;
  item: HealthDayItem;
  title: string;
  detail: string;
}

const describe = (t: TFunction, item: HealthDayItem): Omit<HealthRow, 'key' | 'item'> => {
  const kind = t(`healthDay.kinds.${item.kind}`);
  switch (item.kind) {
    case 'SLEEP':
      return { title: kind, detail: duration(item.value) };
    case 'WEIGHT':
      return { title: kind, detail: item.value != null ? `${item.value.toFixed(1)} kg` : '' };
    case 'DOSE':
      return { title: item.title ?? kind, detail: [item.value != null ? `${item.value} ${item.unit ?? ''}`.trim() : null, item.state ? t(`healthDay.states.${item.state}`) : null].filter(Boolean).join(' · ') };
    case 'WORKOUT':
      return { title: item.title ?? kind, detail: t('healthDay.minutes', { count: item.value ?? 0 }) };
    case 'MEAL':
    case 'INTAKE':
      return { title: item.title ?? kind, detail: item.value != null && item.kind === 'MEAL' ? `${item.value} kcal` : kind };
    case 'DIARY':
      return { title: kind, detail: [item.value != null ? `${item.value}/10` : null, item.unit, item.text].filter(Boolean).join(' · ') };
    case 'VITAL':
      return { title: kind, detail: item.value2 != null ? `${item.value}/${item.value2}` : String(item.value ?? '') };
    default:
      return { title: kind, detail: [item.title, item.text].filter(Boolean).join(' · ') };
  }
};

export const healthRows = (t: TFunction, items: HealthDayItem[]): HealthRow[] => {
  const water = items.filter((item) => item.kind === 'WATER');
  const rows: HealthRow[] = [];
  let waterShown = false;
  for (const item of items) {
    if (item.kind === 'WATER') {
      if (waterShown) continue;
      waterShown = true;
      const total = water.reduce((sum, entry) => sum + (entry.value ?? 0), 0);
      rows.push({ key: 'water', item, title: t('healthDay.kinds.WATER'), detail: t('healthDay.waterGroup', { count: water.length, ml: total }) });
      continue;
    }
    rows.push({ key: `${item.kind}-${item.id}`, item, ...describe(t, item) });
  }
  return rows;
};
