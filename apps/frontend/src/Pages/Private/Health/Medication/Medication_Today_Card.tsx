import { useTranslation } from 'react-i18next';
import type { DoseState, MedicationToday, TodayDose } from '../../../../Hooks/Health/healthTypes';
import { dateLocale } from '../../../../i18n';
import { formatDose } from './medicationFormat';

interface Medication_Today_Card_Props {
  today: MedicationToday;
  busy: string | null;
  onRecord: (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string | null) => void;
  onUndo: (doseId: string) => void;
}

const clockOf = (instant: string) =>
  new Date(instant).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

const OPEN_STATES: DoseState[] = ['DUE', 'MISSED', 'PENDING'];

const Medication_Today_Card = ({ today, busy, onRecord, onUndo }: Medication_Today_Card_Props) => {
  const { t } = useTranslation('health');
  const done = today.doses.filter((dose) => dose.state === 'TAKEN').length;

  const doseRow = (dose: TodayDose) => {
    const key = `${dose.medicationId}|${dose.scheduledAt}`;
    const isBusy = busy === key || (dose.doseId !== null && busy === dose.doseId);
    return (
      <div key={key} className={`Medication_Dose state-${dose.state.toLowerCase()}`}>
        <em>{dose.time}</em>
        <span>
          {dose.name}
          <small>{formatDose(t, dose)}</small>
        </span>
        <div className='Medication_Dose_Actions'>
          <b className='Medication_Dose_State'>
            {dose.state === 'TAKEN' && dose.takenAt
              ? t('doses.takenAt', { time: clockOf(dose.takenAt) })
              : t(`doses.states.${dose.state}`)}
          </b>
          {OPEN_STATES.includes(dose.state) ? (
            <>
              <button
                type='button'
                className='Health_see_all primary'
                disabled={isBusy}
                onClick={() => onRecord(dose.medicationId, 'TAKEN', dose.scheduledAt)}
              >
                {t('doses.take')}
              </button>
              <button
                type='button'
                className='Health_see_all'
                disabled={isBusy}
                onClick={() => onRecord(dose.medicationId, 'SKIPPED', dose.scheduledAt)}
              >
                {t('doses.skip')}
              </button>
            </>
          ) : (
            dose.doseId && (
              <button type='button' className='Health_see_all' disabled={isBusy} onClick={() => onUndo(dose.doseId!)}>
                {t('doses.undo')}
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('medication.todayTitle')}</span>
          <p className='Health_card_description'>
            {today.doses.length ? t('doses.progress', { done, count: today.doses.length }) : t('doses.noneScheduled')}
          </p>
        </div>
      </div>

      {today.lowStock.length > 0 && (
        <div className='Medication_Low_Stock'>
          {today.lowStock.map((item) => (
            <span key={item.medicationId}>
              {t('doses.lowStock', { name: item.name, count: item.daysLeft ?? 0 })}
            </span>
          ))}
        </div>
      )}

      {today.doses.length > 0 && <div className='Medication_Schedule'>{today.doses.map(doseRow)}</div>}

      {today.asNeeded.length > 0 && (
        <div className='Medication_As_Needed'>
          <span className='Medication_As_Needed_Title'>{t('doses.asNeededTitle')}</span>
          {today.asNeeded.map((item) => {
            const full = item.maxPerDay !== null && item.takenToday >= item.maxPerDay;
            const key = `${item.medicationId}|sos`;
            return (
              <div key={item.medicationId} className='Medication_Dose as-needed'>
                <em>{t('doses.sos')}</em>
                <span>
                  {item.name}
                  <small>
                    {item.maxPerDay
                      ? t('doses.takenTodayMax', { count: item.takenToday, max: item.maxPerDay })
                      : t('doses.takenToday', { count: item.takenToday })}
                    {item.lastTakenAt && ` · ${t('doses.lastAt', { time: clockOf(item.lastTakenAt) })}`}
                  </small>
                </span>
                <div className='Medication_Dose_Actions'>
                  {item.lastDoseId && (
                    <button
                      type='button'
                      className='Health_see_all'
                      disabled={busy === item.lastDoseId}
                      onClick={() => onUndo(item.lastDoseId!)}
                    >
                      {t('doses.undo')}
                    </button>
                  )}
                  <button
                    type='button'
                    className={`Health_see_all${full ? '' : ' primary'}`}
                    disabled={busy === key}
                    title={full ? t('doses.atLimit') : undefined}
                    onClick={() => onRecord(item.medicationId, 'TAKEN', null)}
                  >
                    {t('doses.takeNow')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default Medication_Today_Card;
