import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { DayItem } from '../../../../Hooks/Health/dayTypes';
import { KIND_COLORS, clockOf, describeItem, groupWater } from './dayFormat';

interface Day_Timeline_Props {
  items: DayItem[];
  isToday: boolean;
  busy: string | null;
  onDose: (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string) => void;
}

const Day_Timeline = ({ items, isToday, busy, onDose }: Day_Timeline_Props) => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const rows = groupWater(items);

  return (
    <section className='Health_card Day_Timeline'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('day.timeline.title')}</span>
          <p className='Health_card_description'>{t('day.timeline.description')}</p>
        </div>
      </div>

      {rows.length ? (
        <ol>
          {rows.map(({ key, item, count, totalMl, times }) => {
            const row = describeItem(t, item);
            const doseOpen = item.kind === 'DOSE' && (item.state === 'DUE' || item.state === 'MISSED' || item.state === 'PENDING');
            return (
              <li key={key} className={`Day_Row kind-${item.kind.toLowerCase()}${item.state ? ` state-${item.state.toLowerCase()}` : ''}`}>
                <time>{clockOf(item.at) || t('day.timeline.noTime')}</time>
                <span className='Day_Dot' style={{ background: KIND_COLORS[item.kind] }} aria-hidden='true' />
                <div className='Day_Row_Body'>
                  <button type='button' className='Day_Row_Title' onClick={() => row.link && navigate(row.link)}>
                    {row.title}
                  </button>
                  <span className='Day_Row_Detail'>
                    {item.kind === 'WATER'
                      ? t('day.items.waterGroup', { count, ml: totalMl.toLocaleString(), times: times.join(', ') })
                      : row.detail}
                  </span>
                </div>
                {item.kind === 'DOSE' && item.state && <span className='Day_State'>{t(`doses.states.${item.state}`)}</span>}
                {doseOpen && isToday && item.ref && item.at && (
                  <span className='Day_Row_Actions'>
                    <button
                      type='button'
                      className='primary'
                      disabled={busy === `${item.ref}|${item.at}`}
                      onClick={() => onDose(item.ref!, 'TAKEN', item.at!)}
                    >
                      {t('doses.take')}
                    </button>
                    <button type='button' disabled={busy === `${item.ref}|${item.at}`} onClick={() => onDose(item.ref!, 'SKIPPED', item.at!)}>
                      {t('doses.skip')}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className='Health_empty'>{t('day.timeline.empty')}</div>
      )}
    </section>
  );
};

export default Day_Timeline;
