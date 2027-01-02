import type { HeartZoneSeconds } from './heartZones';

/** A meta da OMS: 150 minutos moderados por semana (ou 75 vigorosos). */
export const WHO_INTENSITY_MINUTES = 150;

/**
 * Minutos de intensidade como a OMS (e a Huawei) os contam: os moderados
 * valem 1 e os vigorosos (zonas forte e máxima) valem 2.
 */
export function intensityMinutes(zones: (HeartZoneSeconds | null)[]): number {
  let seconds = 0;
  for (const zone of zones) {
    if (!zone) continue;
    seconds += (zone.moderate ?? 0) + 2 * ((zone.hard ?? 0) + (zone.peak ?? 0));
  }
  return Math.round(seconds / 60);
}
