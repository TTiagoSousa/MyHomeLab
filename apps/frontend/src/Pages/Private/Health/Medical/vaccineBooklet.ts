import type { TFunction } from 'i18next';
import type { Vaccine } from '../../../../Hooks/Health/medicalTypes';
import { formatDate } from './medicalFormat';

export interface VaccineGroup {
  name: string;
  doses: Vaccine[];
}

export const groupVaccines = (vaccines: Vaccine[]): VaccineGroup[] => {
  const groups = new Map<string, VaccineGroup>();
  for (const vaccine of vaccines) {
    const key = vaccine.name.trim().toLocaleLowerCase();
    const group = groups.get(key) ?? { name: vaccine.name, doses: [] };
    group.doses.push(vaccine);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      doses: [...group.doses].sort((a, b) => (a.date ?? a.dueDate ?? '').localeCompare(b.date ?? b.dueDate ?? '')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export const printBooklet = (t: TFunction, vaccines: Vaccine[], ownerName: string | null) => {
  const rows = groupVaccines(vaccines)
    .flatMap((group) =>
      group.doses.map(
        (dose) => `<tr>
          <td>${escapeHtml(group.name)}</td>
          <td>${escapeHtml(t(`medical.vaccines.statuses.${dose.status}`))}</td>
          <td>${dose.date ? escapeHtml(formatDate(dose.date)) : '—'}</td>
          <td>${dose.dueDate ? escapeHtml(formatDate(dose.dueDate)) : '—'}</td>
          <td>${escapeHtml(dose.dose ?? '—')}</td>
          <td>${escapeHtml(dose.lot ?? '—')}</td>
          <td>${escapeHtml(dose.place ?? '—')}</td>
        </tr>`,
      ),
    )
    .join('');
  const heads = ['vaccine', 'status', 'date', 'dueDate', 'dose', 'lot', 'place']
    .map((key) => `<th>${escapeHtml(t(`medical.vaccines.print.columns.${key}`))}</th>`)
    .join('');
  const page = window.open('', '_blank');
  if (!page) return false;
  page.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(t('medical.vaccines.print.title'))}</title>
    <style>
      body{font-family:system-ui,sans-serif;margin:32px;color:#111}
      h1{font-size:20px;margin:0 0 4px}
      p{margin:0 0 18px;color:#555;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:12.5px}
      th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}
      th{background:#eee}
    </style></head><body>
    <h1>${escapeHtml(t('medical.vaccines.print.title'))}</h1>
    <p>${escapeHtml([ownerName, t('medical.vaccines.print.printedOn', { date: formatDate(new Date().toISOString().slice(0, 10)) })].filter(Boolean).join(' · '))}</p>
    <table><thead><tr>${heads}</tr></thead><tbody>${rows}</tbody></table>
    </body></html>`);
  page.document.close();
  page.focus();
  page.print();
  return true;
};
