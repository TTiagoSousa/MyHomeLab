import type { TFunction } from 'i18next';
import type { DayItem, DayItemKind, MonthKind } from '../../../../Hooks/Health/dayTypes';
import { dateInput, formatDuration, timeInput } from '../Shared/healthFormat';
import { areaLabelKey } from '../Diary/diaryFormat';
import { typeName } from '../Exercise/exerciseFormat';
import { specialtyLabel } from '../Medical/medicalFormat';
import type { DiaryKind } from '../../../../Hooks/Health/healthTypes';

export const KIND_COLORS: Record<DayItemKind | MonthKind, string> = {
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
  MOOD: '#eab308',
};

export const MONTH_KINDS: MonthKind[] = ['SLEEP', 'WATER', 'MEAL', 'INTAKE', 'WORKOUT', 'MOOD', 'DIARY', 'WEIGHT', 'VITAL'];

export const shiftDay = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateInput(date);
};

export const clockOf = (iso: string | null) => (iso ? timeInput(new Date(iso)) : '');

const number = (value: number | null, digits = 0) =>
  value == null ? '' : value.toLocaleString(undefined, { maximumFractionDigits: digits });

const vitalValue = (item: DayItem) => {
  if (item.sub === 'BLOOD_PRESSURE') return `${number(item.value)}/${number(item.value2)} mmHg`;
  if (item.sub === 'GLUCOSE') return `${number(item.value)} mg/dL`;
  return `${number(item.value, 1)} °C`;
};

export interface DayRow {
  title: string;
  detail: string;
  link: string | null;
}

export const describeItem = (t: TFunction, item: DayItem): DayRow => {
  switch (item.kind) {
    case 'SLEEP':
      return {
        title: t(item.sub === 'NAP' ? 'day.items.nap' : 'day.items.sleep'),
        detail: [formatDuration(item.value), item.end ? t('day.items.wokeAt', { time: clockOf(item.end) }) : null].filter(Boolean).join(' · '),
        link: '/MyHomeLab/Health/Sleep',
      };
    case 'WEIGHT':
      return {
        title: t('day.items.weight'),
        detail: [item.value != null ? `${number(item.value, 1)} kg` : null, item.value2 != null ? t('day.items.fat', { value: number(item.value2, 1) }) : null]
          .filter(Boolean)
          .join(' · '),
        link: '/MyHomeLab/Health/Weight',
      };
    case 'DOSE':
      return {
        title: item.title ?? '',
        detail: [item.value != null ? `${number(item.value, 2)} ${item.unit ?? ''}`.trim() : null, item.end ? t('doses.takenAt', { time: clockOf(item.end) }) : null]
          .filter(Boolean)
          .join(' · '),
        link: '/MyHomeLab/Health/Medication',
      };
    case 'INTAKE':
      return {
        title: item.title ?? t(`intakes.kinds.${item.sub}`),
        detail: [t(`intakes.kinds.${item.sub}`), item.value2 ? `${item.value2} ml` : item.value && item.value !== 1 ? `× ${number(item.value, 1)}` : null]
          .filter(Boolean)
          .join(' · '),
        link: '/MyHomeLab/Health/Intakes',
      };
    case 'WATER':
      return { title: t('day.items.water'), detail: `${number(item.value)} ml`, link: '/MyHomeLab/Health/Water' };
    case 'MEAL':
      return {
        title: t(`nutrition.mealTypes.${item.sub}`),
        detail: [item.title, item.value != null ? `${number(item.value)} kcal` : null].filter(Boolean).join(' · '),
        link: '/MyHomeLab/Health/Nutrition',
      };
    case 'WORKOUT':
      return {
        title: item.title ?? typeName(t, item.sub ?? 'other'),
        detail: [t('day.items.minutes', { count: item.value ?? 0 }), item.value2 != null ? `${number(item.value2)} kcal` : null].filter(Boolean).join(' · '),
        link: `/MyHomeLab/Health/Exercise/${item.ref}`,
      };
    case 'DIARY':
      return {
        title: [t(`diary.kinds.${item.sub}`), item.title ? t(areaLabelKey(item.sub as DiaryKind, item.title), { defaultValue: item.title }) : null]
          .filter(Boolean)
          .join(' · '),
        detail: [item.value != null ? `${item.value}/10` : null, item.unit, item.text].filter(Boolean).join(' · '),
        link: item.ref ? `/MyHomeLab/Health/Problems/${item.ref}` : '/MyHomeLab/Health/Diary',
      };
    case 'FAST_START':
      return { title: t('day.items.fastStart'), detail: t('day.items.fastTarget', { count: item.value ?? 0 }), link: '/MyHomeLab/Health/Fasting' };
    case 'FAST_END':
      return {
        title: t('day.items.fastEnd'),
        detail: t('day.items.fastDone', { count: item.value ?? 0, target: item.value2 ?? 0 }),
        link: '/MyHomeLab/Health/Fasting',
      };
    case 'VITAL':
      return { title: t(`body.vitals.kinds.${item.sub}`), detail: vitalValue(item), link: '/MyHomeLab/Health/Vitals' };
    case 'APPOINTMENT':
      return {
        title: t('day.items.appointment', { name: specialtyLabel(t, item.sub ?? 'OTHER') }),
        detail: [item.title, item.text].filter(Boolean).join(' · '),
        link: '/MyHomeLab/Health/Medical',
      };
    case 'EXAM':
      return {
        title: t('medical.upcoming.exam', { name: item.title ?? '' }),
        detail: t(`medical.examKinds.${item.sub}`),
        link: '/MyHomeLab/Health/Medical',
      };
    case 'VACCINE':
      return { title: t('day.items.vaccine', { name: item.title ?? '' }), detail: item.text ?? '', link: '/MyHomeLab/Health/Medical' };
  }
};

export interface TimelineEntry {
  key: string;
  item: DayItem;
  count: number;
  totalMl: number;
  times: string[];
}

export const groupWater = (items: DayItem[]): TimelineEntry[] => {
  const water = items.filter((item) => item.kind === 'WATER');
  const rows: TimelineEntry[] = [];
  let waterAdded = false;
  for (const item of items) {
    if (item.kind !== 'WATER') {
      rows.push({ key: `${item.kind}-${item.id}`, item, count: 1, totalMl: 0, times: [] });
      continue;
    }
    if (waterAdded) continue;
    waterAdded = true;
    rows.push({
      key: 'water',
      item,
      count: water.length,
      totalMl: water.reduce((sum, entry) => sum + (entry.value ?? 0), 0),
      times: water.map((entry) => clockOf(entry.at)),
    });
  }
  return rows;
};
