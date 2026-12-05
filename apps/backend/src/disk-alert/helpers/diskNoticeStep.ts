/** Depois do primeiro aviso, só se volta a avisar a cada degrau de 5%. */
export const DISK_NOTICE_STEP = 5;

/**
 * Se uma medição nova merece aviso nas notificações: nunca avisou (null), ou subiu para
 * um degrau de 5% acima do do último aviso (ex.: 91% → 95%). Descer, ou mexer dentro do
 * mesmo degrau, não avisa.
 */
export function diskNoticeStep(
  notifiedPercent: number | null,
  percent: number,
  step = DISK_NOTICE_STEP,
): boolean {
  if (notifiedPercent === null) return true;
  return Math.floor(percent / step) > Math.floor(notifiedPercent / step);
}
