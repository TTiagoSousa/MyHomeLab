import { useTranslation } from 'react-i18next';
import { CALENDAR_MAX_REMINDERS } from '@myhomelab/shared';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import * as Icon from '../../../Imports/icons';

const REMINDER_MINUTES = ['0', '5', '10', '15', '30', '60', '1440'];

interface Calendar_Reminders_Props {
  reminders: string[];
  onChange: (reminders: string[]) => void;
}

const Calendar_Reminders = ({ reminders, onChange }: Calendar_Reminders_Props) => {
  const { t } = useTranslation('calendar');

  const optionsFor = (value: string) => {
    const values = REMINDER_MINUTES.includes(value) ? REMINDER_MINUTES : [...REMINDER_MINUTES, value];
    return values.map((minutes) => ({
      value: minutes,
      label: REMINDER_MINUTES.includes(minutes) ? t(`reminder.${minutes}`) : t('reminder.custom', { count: Number(minutes) }),
    }));
  };

  const add = () => {
    const next = REMINDER_MINUTES.find((minutes) => !reminders.includes(minutes)) ?? REMINDER_MINUTES[0];
    onChange([...reminders, next]);
  };

  return (
    <div className='Todo_Detail_Field'>
      <span>{t('detail.reminders')}</span>
      {!reminders.length && <small className='Calendar_field_empty'>{t('reminder.none')}</small>}
      {reminders.map((value, index) => (
        <div key={index} className='Calendar_reminder_row'>
          <Global_Dropdown value={value} options={optionsFor(value)} onChange={(next) => onChange(reminders.map((item, position) => (position === index ? next : item)))} maxVisibleOptions={8} />
          <button
            type='button'
            className='Todo_Detail_Link_Remove'
            onClick={() => onChange(reminders.filter((_, position) => position !== index))}
            aria-label={t('detail.removeReminder')}
            title={t('detail.removeReminder')}
          >
            <Icon.Close />
          </button>
        </div>
      ))}
      {reminders.length < CALENDAR_MAX_REMINDERS && (
        <button type='button' className='Calendar_field_add' onClick={add}>
          <Icon.Plus />
          <span>{t('detail.addReminder')}</span>
        </button>
      )}
    </div>
  );
};

export default Calendar_Reminders;
