import { useTranslation } from 'react-i18next';
import { useHealthMonth } from '../../../../Hooks/Health/useHealthMonth';
import { dateLocale } from '../../../../i18n';
import { monthLabel } from '../Shared/healthFormat';
import { KIND_COLORS, MONTH_KINDS } from './dayFormat';

interface Day_Month_Calendar_Props {
  day: string;
  today: string;
  onPick: (day: string) => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

const Day_Month_Calendar = ({ day, today, onPick }: Day_Month_Calendar_Props) => {
  const { t } = useTranslation('health');
  const month = day.slice(0, 7);
  const { data } = useHealthMonth(month);
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(Date.UTC(2024, 0, 1 + index)).toLocaleDateString(dateLocale(), { weekday: 'narrow', timeZone: 'UTC' }),
  );
  const shiftMonth = (delta: number) => {
    const target = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    const pick = `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(Number(day.slice(8)), last))}`;
    onPick(pick > today ? today : pick);
  };

  return (
    <section className='Health_card Day_Month'>
      <div className='Day_Month_Head'>
        <button type='button' aria-label={t('day.month.previous')} onClick={() => shiftMonth(-1)}>
          ‹
        </button>
        <span className='Health_card_title'>{monthLabel(month)}</span>
        <button type='button' aria-label={t('day.month.next')} disabled={month >= today.slice(0, 7)} onClick={() => shiftMonth(1)}>
          ›
        </button>
      </div>
      <div className='Day_Month_Grid'>
        {weekdays.map((weekday, index) => (
          <span key={`weekday-${index}`} className='Day_Month_Weekday' aria-hidden='true'>
            {weekday}
          </span>
        ))}
        {Array.from({ length: lead }, (_, index) => (
          <span key={`lead-${index}`} aria-hidden='true' />
        ))}
        {Array.from({ length }, (_, index) => {
          const key = `${month}-${pad(index + 1)}`;
          const kinds = data?.days[key] ?? [];
          return (
            <button
              key={key}
              type='button'
              className={`Day_Month_Day${key === day ? ' selected' : ''}${key === today ? ' today' : ''}`}
              disabled={key > today}
              aria-pressed={key === day}
              aria-label={t('day.month.dayLabel', { day: index + 1, count: kinds.length })}
              onClick={() => onPick(key)}
            >
              <span>{index + 1}</span>
              <span className='Day_Month_Dots' aria-hidden='true'>
                {MONTH_KINDS.filter((kind) => kinds.includes(kind)).slice(0, 5).map((kind) => (
                  <i key={kind} style={{ background: KIND_COLORS[kind] }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className='Day_Month_Legend'>
        {MONTH_KINDS.map((kind) => (
          <span key={kind}>
            <i style={{ background: KIND_COLORS[kind] }} aria-hidden='true' />
            {t(`day.kinds.${kind}`)}
          </span>
        ))}
      </div>
    </section>
  );
};

export default Day_Month_Calendar;
