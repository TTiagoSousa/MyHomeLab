import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { UpcomingItem } from '../../../../Hooks/Health/medicalTypes';
import { timeInput } from '../Shared/healthFormat';
import { formatDate, relativeDays, specialtyLabel, todayInput } from './medicalFormat';

interface Medical_Upcoming_Card_Props {
  upcoming: UpcomingItem[];
}

const upcomingText = (t: TFunction, item: UpcomingItem) => {
  const date = formatDate(item.date);
  if (item.kind === 'APPOINTMENT') return t('medical.upcoming.appointment', { name: specialtyLabel(t, item.title) });
  if (item.kind === 'FOLLOW_UP') return t('medical.upcoming.followUp', { name: specialtyLabel(t, item.title), date });
  if (item.kind === 'VACCINE') return t('medical.upcoming.vaccine', { name: item.title });
  if (item.kind === 'EXAM') return t('medical.upcoming.exam', { name: item.title });
  return t('medical.upcoming.lens');
};

const Medical_Upcoming_Card = ({ upcoming }: Medical_Upcoming_Card_Props) => {
  const { t } = useTranslation('health');
  const today = todayInput();

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('medical.upcoming.title')}</span>
          <p className='Health_card_description'>{t('medical.upcoming.telegram')}</p>
        </div>
      </div>

      {upcoming.length ? (
        <div className='Medical_Upcoming'>
          {upcoming.map((item) => (
            <div key={`${item.kind}-${item.id}`} className={`Medical_Upcoming_Item${item.overdue ? ' overdue' : ''}`}>
              <em>
                {formatDate(item.date)}
                {item.at ? ` · ${timeInput(new Date(item.at))}` : ''}
              </em>
              <span className='Medical_Upcoming_Kind'>{t(`medical.upcoming.kinds.${item.kind}`)}</span>
              <span className='Medical_Upcoming_Text'>{upcomingText(t, item)}</span>
              <small>{item.overdue ? t('medical.upcoming.overdue', { when: relativeDays(t, item.date, today) }) : relativeDays(t, item.date, today)}</small>
            </div>
          ))}
        </div>
      ) : (
        <div className='Health_empty'>{t('medical.upcoming.empty')}</div>
      )}
    </section>
  );
};

export default Medical_Upcoming_Card;
