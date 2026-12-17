import { WorkflowSettings } from '../workflow.types';

const asRecord = (raw: unknown) =>
  (typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? raw
    : {}) as Record<string, unknown>;

const given = (value: unknown) =>
  value !== undefined && value !== null && value !== '';

const time = (value: unknown) =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? value
    : undefined;

/**
 * As regras do workflow, só com os campos conhecidos e dentro dos limites. Com `current`,
 * junta ao que já havia: só muda o que vem (um campo a null ou vazio apaga-se). As horas
 * de silêncio só valem com as duas; o workflow de erro é validado por quem chama (dono).
 */
export function cleanSettings(
  raw: unknown,
  current?: unknown,
): WorkflowSettings {
  const input = { ...asRecord(current), ...asRecord(raw) };
  const settings: WorkflowSettings = {};
  const sends = Number(input.maxSendsPerDay);
  if (given(input.maxSendsPerDay) && Number.isFinite(sends)) {
    settings.maxSendsPerDay = Math.min(1000, Math.max(0, Math.round(sends)));
  }
  const tokens = Number(input.maxTokensPerDay);
  if (given(input.maxTokensPerDay) && Number.isFinite(tokens)) {
    settings.maxTokensPerDay = Math.min(
      100_000_000,
      Math.max(0, Math.round(tokens)),
    );
  }
  const days = Number(input.retentionDays);
  if (given(input.retentionDays) && Number.isFinite(days)) {
    settings.retentionDays = Math.min(365, Math.max(1, Math.round(days)));
  }
  if (time(input.quietFrom) && time(input.quietTo)) {
    settings.quietFrom = time(input.quietFrom);
    settings.quietTo = time(input.quietTo);
  }
  if (input.serial === true) settings.serial = true;
  if (given(input.onError)) {
    const onError = asRecord(input.onError);
    const workflowId =
      typeof onError.workflowId === 'string' ? onError.workflowId.trim() : '';
    settings.onError = {
      notify: onError.notify !== false,
      ...(workflowId ? { workflowId: workflowId.slice(0, 60) } : {}),
    };
  }
  return settings;
}
