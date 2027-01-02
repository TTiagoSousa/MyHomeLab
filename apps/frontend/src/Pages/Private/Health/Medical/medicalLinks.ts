import type { TFunction } from 'i18next';
import type { HealthCondition } from '../../../../Hooks/Health/healthTypes';
import type { Appointment, IllnessEpisode } from '../../../../Hooks/Health/medicalTypes';
import { formatDate, specialtyLabel } from './medicalFormat';

export interface MedicalLinkSources {
  conditions: HealthCondition[];
  illnesses: IllnessEpisode[];
  appointments: Appointment[];
}

export const conditionOptions = (t: TFunction, sources: MedicalLinkSources) =>
  sources.conditions.map((condition) => ({
    value: condition.id,
    label: `${condition.name} · ${t(`conditions.kinds.${condition.kind}`)}`,
  }));

export const illnessOptions = (sources: MedicalLinkSources) =>
  sources.illnesses.map((illness) => ({ value: illness.id, label: `${illness.name} · ${formatDate(illness.startDate)}` }));

export const appointmentOptions = (t: TFunction, sources: MedicalLinkSources) =>
  sources.appointments.map((appointment) => ({
    value: appointment.id,
    label: `${formatDate(appointment.at.slice(0, 10))} · ${specialtyLabel(t, appointment.specialty)}${appointment.doctor ? ` · ${appointment.doctor}` : ''}`,
  }));
