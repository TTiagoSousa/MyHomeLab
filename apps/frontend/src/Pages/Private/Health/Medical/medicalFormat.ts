import type { TFunction } from 'i18next';
import { dateLocale } from '../../../../i18n';
import type {
  ExamKind,
  ExamStatus,
  Specialty,
  VaccineDueSource,
  VaccineSite,
  VisionKind,
} from '../../../../Hooks/Health/medicalTypes';
import { dateInput } from '../Shared/healthFormat';

export type MedicalTab = 'appointments' | 'vaccines' | 'exams' | 'illnesses' | 'vision';

export const MEDICAL_TABS: MedicalTab[] = ['appointments', 'vaccines', 'exams', 'illnesses', 'vision'];

export const SPECIALTIES: Specialty[] = [
  'GENERAL',
  'DENTIST',
  'EYES',
  'DERMATOLOGY',
  'CARDIOLOGY',
  'ORTHOPEDICS',
  'PHYSIOTHERAPY',
  'PSYCHOLOGY',
  'OTHER',
];

export const EXAM_KINDS: ExamKind[] = ['XRAY', 'ULTRASOUND', 'CT', 'MRI', 'ECG', 'ENDOSCOPY', 'OTHER'];

export const VISION_KINDS: VisionKind[] = ['GLASSES', 'CONTACTS'];

export const EXAM_STATUSES: ExamStatus[] = ['REQUESTED', 'SCHEDULED', 'DONE'];

export const VACCINE_DUE_SOURCES: VaccineDueSource[] = ['BOOKLET', 'DOCTOR', 'NURSE', 'NATIONAL_PLAN', 'OTHER'];

export const VACCINE_SITES: VaccineSite[] = ['LEFT_ARM', 'RIGHT_ARM', 'LEFT_LEG', 'RIGHT_LEG', 'ORAL', 'OTHER'];

export const COMMON_VACCINES = [
  'tetanus',
  'flu',
  'covid',
  'hepatitisA',
  'hepatitisB',
  'hpv',
  'measles',
  'pneumococcal',
  'yellowFever',
];

export const LENS_CYCLES = [1, 14, 30];

const DAY_MS = 24 * 60 * 60 * 1000;

const utcDate = (day: string) => new Date(`${day}T12:00:00Z`);

export const todayInput = () => dateInput(new Date());

export const addMonths = (day: string, months: number) => {
  const date = utcDate(day);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
};

export const daysBetween = (from: string, to: string) =>
  Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / DAY_MS);

export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export const formatDate = (day: string) =>
  utcDate(day).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const formatShortDate = (day: string) =>
  utcDate(day).toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

export const textOrNull = (value: string) => value.trim() || null;

export const parseDecimal = (value: string) => {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export const decimalInput = (value: number | null) => (value == null ? '' : String(value));

export const formatDiopter = (value: number | null) => {
  if (value == null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
};

export const formatEye = (sphere: number | null, cylinder: number | null, axis: number | null) => {
  if (sphere == null && cylinder == null && axis == null) return '—';
  const parts = [formatDiopter(sphere)];
  if (cylinder != null) parts.push(formatDiopter(cylinder));
  const text = parts.join(' / ');
  return axis != null ? `${text} × ${axis}°` : text;
};

export const specialtyLabel = (t: TFunction, value: string) =>
  SPECIALTIES.includes(value as Specialty) ? t(`medical.specialties.${value}`) : value;

export const relativeDays = (t: TFunction, day: string, today: string) => {
  const days = daysBetween(today, day);
  if (days === 0) return t('medical.relative.today');
  if (days > 0) return t('medical.relative.in', { count: days });
  return t('medical.relative.ago', { count: -days });
};

export const isScheduled = (at: string) => Date.parse(at) >= Date.now();
