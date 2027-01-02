import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import './Health_Today.scss';
import { useHealthToday } from '../../../../Hooks/Health/useHealthToday';
import { formatDuration } from '../Shared/healthFormat';
import { typeName } from '../Exercise/exerciseFormat';
import { formatDate, relativeDays, specialtyLabel } from '../Medical/medicalFormat';
import Health_Today_Goals from './Health_Today_Goals';
import Health_Today_Insights from './Health_Today_Insights';

const Health_Today = () => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const { today } = useHealthToday();
  if (!today) return null;

  const { readiness, todo } = today;
  const signalValue = (key: string, value: number) =>
    key === 'SLEEP' ? formatDuration(value) : key === 'HRV' ? `${value} ms` : `${value} bpm`;
  const upcomingTitle = (kind: string, title: string) =>
    kind === 'APPOINTMENT' || kind === 'FOLLOW_UP'
      ? t(`medical.upcoming.kinds.${kind}`) + ' · ' + specialtyLabel(t, title)
      : kind === 'LENS'
        ? t('medical.upcoming.lens')
        : `${t(`medical.upcoming.kinds.${kind}`)} · ${title}`;
  const todoCount = todo.dosesDue.length + (todo.waterLeftMl > 0 ? 1 : 0) + (todo.moodLogged ? 0 : 1) + todo.lowStock.length;

  return (
    <>
      <section className='Health_Today'>
        <div className={`Health_Today_Block readiness verdict-${(readiness?.verdict ?? 'none').toLowerCase()}`}>
          <span className='Health_Today_Label'>{t('today.readiness.title')}</span>
          <b className='Health_Today_Verdict'>{readiness ? t(`today.readiness.${readiness.verdict}`) : t('today.readiness.none')}</b>
          {readiness ? (
            <ul className='Health_Today_Signals'>
              {readiness.signals.map((signal) => (
                <li key={signal.key} className={`level-${signal.level.toLowerCase()}`}>
                  <span>{t(`today.signals.${signal.key}`)}</span>
                  <span>
                    {signalValue(signal.key, signal.value)}
                    <small>{t('today.readiness.usual', { value: signalValue(signal.key, signal.baseline) })}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('today.readiness.noneHint')}</p>
          )}
        </div>

        <div className='Health_Today_Block'>
          <span className='Health_Today_Label'>{t('today.todo.title', { count: todoCount })}</span>
          {todoCount === 0 ? (
            <p>{t('today.todo.done')}</p>
          ) : (
            <ul className='Health_Today_List'>
              {todo.dosesDue.map((dose) => (
                <li key={`${dose.medicationId}-${dose.scheduledAt}`}>
                  <button type='button' onClick={() => navigate('/MyHomeLab/Health/Day')}>
                    {t(dose.state === 'MISSED' ? 'today.todo.doseMissed' : 'today.todo.dose', {
                      name: dose.name,
                      time: new Date(dose.scheduledAt).toTimeString().slice(0, 5),
                    })}
                  </button>
                </li>
              ))}
              {todo.waterLeftMl > 0 && (
                <li>
                  <button type='button' onClick={() => navigate('/MyHomeLab/Health/Day')}>
                    {t('today.todo.water', { ml: todo.waterLeftMl.toLocaleString() })}
                  </button>
                </li>
              )}
              {!todo.moodLogged && (
                <li>
                  <button type='button' onClick={() => navigate('/MyHomeLab/Health/Mood')}>
                    {t('today.todo.mood')}
                  </button>
                </li>
              )}
              {todo.lowStock.map((medication) => (
                <li key={medication.medicationId}>
                  <button type='button' onClick={() => navigate('/MyHomeLab/Health/Medication')}>
                    {t('today.todo.stock', { name: medication.name, count: medication.daysLeft ?? 0 })}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className='Health_Today_Block'>
          <span className='Health_Today_Label'>{t('today.next.title')}</span>
          {today.upcoming.length ? (
            <ul className='Health_Today_List'>
              {today.upcoming.map((item) => (
                <li key={`${item.kind}-${item.id}`} className={item.overdue ? 'overdue' : ''}>
                  <button type='button' onClick={() => navigate('/MyHomeLab/Health/Medical')}>
                    {upcomingTitle(item.kind, item.title)}
                  </button>
                  <small>
                    {formatDate(item.date)} · {relativeDays(t, item.date, today.day)}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('today.next.empty')}</p>
          )}
          {today.lastWorkout && (
            <button type='button' className='Health_Today_Workout' onClick={() => navigate(`/MyHomeLab/Health/Exercise/${today.lastWorkout!.id}`)}>
              {t('today.lastWorkout', {
                name: today.lastWorkout.title ?? typeName(t, today.lastWorkout.typeId),
                when: relativeDays(t, today.lastWorkout.day, today.day),
                minutes: today.lastWorkout.minutes,
              })}
            </button>
          )}
        </div>
      </section>

      <div className='Health_Today_Row'>
        <Health_Today_Goals today={today} />
        <Health_Today_Insights today={today} />
      </div>
    </>
  );
};

export default Health_Today;
