import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { REPEAT_ENDS, REPEAT_FREQUENCIES, WEEKDAY_CODES, weekdayCodeOf, type Repeat, type RepeatEnd, type RepeatFrequency } from './calendarRecurrence';
import { weekdayNames } from './calendarDates';

interface Calendar_Repeat_Props {
  repeat: Repeat;
  rule: string | null;
  startDate: string;
  onChange: (repeat: Repeat) => void;
}

const Calendar_Repeat = ({ repeat, rule, startDate, onChange }: Calendar_Repeat_Props) => {
  const { t } = useTranslation('calendar');
  const weekdays = weekdayNames();
  const frequencies: RepeatFrequency[] = repeat.freq === 'CUSTOM' ? [...REPEAT_FREQUENCIES, 'CUSTOM'] : [...REPEAT_FREQUENCIES];
  const frequencyOptions = frequencies.map((value) => ({ value, label: t(`repeat.freq.${value}`) }));
  const endOptions = REPEAT_ENDS.map((value) => ({ value, label: t(`repeat.end.${value}`) }));
  const repeating = repeat.freq !== 'NONE' && repeat.freq !== 'CUSTOM';

  const setFrequency = (freq: RepeatFrequency) => {
    const byDay = freq === 'WEEKLY' && !repeat.byDay.length && startDate ? [weekdayCodeOf(startDate)] : repeat.byDay;
    onChange({ ...repeat, freq, byDay });
  };

  const toggleDay = (code: string) => {
    const byDay = repeat.byDay.includes(code) ? repeat.byDay.filter((item) => item !== code) : [...repeat.byDay, code];
    onChange({ ...repeat, byDay });
  };

  return (
    <div className='Todo_Detail_Grid Calendar_repeat'>
      <div className='Todo_Detail_Field'>
        <span>{t('detail.repeat')}</span>
        <Global_Dropdown value={repeat.freq} options={frequencyOptions} onChange={(value) => setFrequency(value as RepeatFrequency)} maxVisibleOptions={6} />
      </div>
      <label className='Todo_Detail_Field'>
        <span>{repeating ? t(`repeat.every.${repeat.freq}`, { count: repeat.interval }) : t('repeat.interval')}</span>
        <Global_Input
          type='number'
          min='1'
          max='99'
          value={String(repeat.interval)}
          disabled={!repeating}
          onChange={(e) => onChange({ ...repeat, interval: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })}
        />
      </label>

      {repeat.freq === 'CUSTOM' && (
        <div className='Todo_Detail_Field wide'>
          <span>{t('repeat.customRule')}</span>
          <code className='Calendar_rule'>{rule}</code>
        </div>
      )}

      {repeat.freq === 'WEEKLY' && (
        <div className='Todo_Detail_Field wide'>
          <span>{t('repeat.weekdays')}</span>
          <div className='Calendar_weekdays'>
            {WEEKDAY_CODES.map((code, index) => (
              <button key={code} type='button' title={weekdays[index]} className={repeat.byDay.includes(code) ? 'active' : ''} aria-pressed={repeat.byDay.includes(code)} onClick={() => toggleDay(code)}>
                {weekdays[index].slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      )}

      {repeating && (
        <>
          <div className='Todo_Detail_Field'>
            <span>{t('repeat.ends')}</span>
            <Global_Dropdown value={repeat.end} options={endOptions} onChange={(value) => onChange({ ...repeat, end: value as RepeatEnd })} />
          </div>
          <label className='Todo_Detail_Field'>
            <span>{repeat.end === 'count' ? t('repeat.times') : t('repeat.untilDate')}</span>
            {repeat.end === 'count' ? (
              <Global_Input
                type='number'
                min='1'
                max='999'
                value={String(repeat.count)}
                onChange={(e) => onChange({ ...repeat, count: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })}
              />
            ) : (
              <Global_Input type='date' value={repeat.until} min={startDate} disabled={repeat.end === 'never'} onChange={(e) => onChange({ ...repeat, until: e.target.value })} />
            )}
          </label>
        </>
      )}
    </div>
  );
};

export default Calendar_Repeat;
