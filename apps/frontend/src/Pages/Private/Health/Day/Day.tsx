import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import './Day.scss';
import { useHealthDay } from '../../../../Hooks/Health/useHealthDay';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import { dateInput, formatDay } from '../Shared/healthFormat';
import Day_Summary from './Day_Summary';
import Day_Quick_Log from './Day_Quick_Log';
import Day_Timeline from './Day_Timeline';
import Day_Note_Card from './Day_Note_Card';
import Day_Habits_Card from './Day_Habits_Card';
import Day_Month_Calendar from './Day_Month_Calendar';
import { shiftDay } from './dayFormat';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const Day = () => {
  const { t } = useTranslation('health');
  const [params, setParams] = useSearchParams();
  const todayKey = dateInput(new Date());
  const requested = params.get('day') ?? '';
  const day = DAY.test(requested) && requested <= todayKey ? requested : todayKey;
  const { data, loading, busy, error, addWater, recordDose, saveDiary, saveNote, checkHabit, addHabit } = useHealthDay(day);
  const isToday = day === todayKey;

  const goTo = (target: string) => setParams(target === todayKey ? {} : { day: target });

  return (
    <div className='Health_Dashboard Day_Page'>
      <Health_Dashboard_Header
        title={t('day.title')}
        action={
          <div className='Day_Nav'>
            <button type='button' aria-label={t('day.previous')} onClick={() => goTo(shiftDay(day, -1))}>
              ‹
            </button>
            <span>{isToday ? t('day.today') : formatDay(day)}</span>
            <button type='button' aria-label={t('day.next')} disabled={isToday} onClick={() => goTo(shiftDay(day, 1))}>
              ›
            </button>
            {!isToday && (
              <button type='button' className='Health_see_all' onClick={() => goTo(todayKey)}>
                {t('day.backToToday')}
              </button>
            )}
          </div>
        }
      />

      {error && <div className='Health_empty'>{error}</div>}

      {data && (
        <>
          <Day_Summary summary={data.summary} />
          <Day_Quick_Log busy={busy} onWater={(ml) => void addWater(ml)} onDiary={saveDiary} />

          <div className='Day_Layout'>
            <Day_Timeline
              items={data.items}
              isToday={isToday}
              busy={busy}
              onDose={(medicationId, status, scheduledAt) => void recordDose(medicationId, status, scheduledAt)}
            />
            <aside className='Day_Side'>
              <Day_Month_Calendar day={day} today={todayKey} onPick={goTo} />
              <Day_Note_Card key={`${day}-${data.note?.id ?? 'none'}`} note={data.note} mood={data.mood} saving={busy === 'note'} onSave={saveNote} />
              <Day_Habits_Card habits={data.habits} busy={busy} onCheck={(id, done) => void checkHabit(id, done)} onAdd={addHabit} />
            </aside>
          </div>
        </>
      )}

      {loading && !data && <div className='Health_empty'>{t('loading')}</div>}
    </div>
  );
};

export default Day;
