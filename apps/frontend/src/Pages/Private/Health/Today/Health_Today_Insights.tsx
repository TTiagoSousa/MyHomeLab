import { useTranslation } from 'react-i18next';
import type { Correlation, HealthToday } from '../../../../Hooks/Health/todayTypes';
import { formatDuration } from '../Shared/healthFormat';

interface Health_Today_Insights_Props {
  today: HealthToday;
}

const effectValue = (correlation: Correlation, value: number) => {
  if (correlation.key === 'CAFFEINE_SLEEP' || correlation.key === 'ALCOHOL_SLEEP') return formatDuration(value);
  if (correlation.key === 'ALCOHOL_RESTING_HR') return `${value} bpm`;
  if (correlation.key === 'WORKOUT_MOOD') return `${value}/5`;
  return `${value}/10`;
};

const Health_Today_Insights = ({ today }: Health_Today_Insights_Props) => {
  const { t } = useTranslation('health');
  const { form, correlations } = today;

  return (
    <section className='Health_Today_Card'>
      <span className='Health_Today_Label'>{t('today.form.title')}</span>
      {form ? (
        <div className={`Health_Today_Form advice-${form.advice.toLowerCase()}`}>
          <b>{t(`today.form.${form.advice}`)}</b>
          <span>{t('today.form.detail', { acute: form.acuteMin, chronic: form.chronicMin })}</span>
        </div>
      ) : (
        <p className='Health_Today_Hint'>{t('today.form.none')}</p>
      )}

      <span className='Health_Today_Label'>{t('today.correlations.title')}</span>
      {correlations.length ? (
        <>
          <ul className='Health_Today_Correlations'>
            {correlations.map((correlation) => (
              <li key={correlation.key}>
                <span>{t(`today.correlations.${correlation.key}`)}</span>
                <small>
                  {t('today.correlations.values', {
                    with: effectValue(correlation, correlation.withValue),
                    without: effectValue(correlation, correlation.withoutValue),
                    withDays: correlation.withDays,
                    withoutDays: correlation.withoutDays,
                  })}
                </small>
              </li>
            ))}
          </ul>
          <p className='Health_Today_Hint'>{t('today.correlations.caveat')}</p>
        </>
      ) : (
        <p className='Health_Today_Hint'>{t('today.correlations.none')}</p>
      )}
    </section>
  );
};

export default Health_Today_Insights;
