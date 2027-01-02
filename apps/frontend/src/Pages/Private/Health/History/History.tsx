import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import { useHealthHistory } from '../../../../Hooks/Health/useHealthHistory';
import type { HealthHistoryItem } from '../../../../Hooks/Health/healthTypes';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import { dateLocale } from '../../../../i18n';
import { HISTORY_GROUPS, groupOf, historyPath, type HistoryGroup } from './historyFormat';

const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });

const History = () => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const { items, loading, error } = useHealthHistory();
  const [year, setYear] = useState('');
  const [group, setGroup] = useState<HistoryGroup | ''>('');
  const [conditionId, setConditionId] = useState('');

  const years = [...new Set(items.map((item) => item.date.slice(0, 4)))];
  const conditions = [...new Map(items.filter((item) => item.conditionId).map((item) => [item.conditionId!, item.conditionName!])).entries()];
  const shown = items.filter(
    (item) =>
      (!year || item.date.startsWith(year)) &&
      (!group || groupOf(item.kind) === group) &&
      (!conditionId || item.conditionId === conditionId),
  );
  const byYear = shown.reduce<Record<string, HealthHistoryItem[]>>((acc, item) => {
    (acc[item.date.slice(0, 4)] ??= []).push(item);
    return acc;
  }, {});

  const title = (item: HealthHistoryItem) => {
    const kind = t(`history.kinds.${item.kind}`);
    const code =
      item.kind === 'APPOINTMENT' && item.code
        ? t(`medical.specialties.${item.code}`)
        : item.kind === 'EXAM' && item.code
          ? t(`medical.examKinds.${item.code}`)
          : item.kind === 'DOCUMENT' && item.code
            ? t(`documents.kinds.${item.code}`)
            : null;
    return [code ?? kind, item.title].filter(Boolean).join(' · ');
  };

  const detail = (item: HealthHistoryItem) => {
    if (item.kind === 'LAB') return item.outOfRange ? t('labs.outCount', { count: item.outOfRange }) : t('history.allInRange');
    if (item.kind === 'ILLNESS' && item.endDate) return [t('history.until', { day: dayLabel(item.endDate) }), item.detail].filter(Boolean).join(' · ');
    return item.detail;
  };

  return (
    <div className='Health_Dashboard'>
      <Health_Dashboard_Header title={t('history.title')} />
      <p className='Health_card_description'>{t('history.description')}</p>

      <section className='Health_card'>
        <div className='History_Filters'>
          <div className='Health_Form_Field'>
            <label htmlFor='history-year'>{t('history.filters.year')}</label>
            <Global_Dropdown
              id='history-year'
              value={year}
              searchable={false}
              onChange={setYear}
              options={[{ value: '', label: t('history.filters.all') }, ...years.map((value) => ({ value, label: value }))]}
            />
          </div>
          <div className='Health_Form_Field'>
            <label htmlFor='history-kind'>{t('history.filters.kind')}</label>
            <Global_Dropdown
              id='history-kind'
              value={group}
              searchable={false}
              onChange={(value) => setGroup(value as HistoryGroup | '')}
              options={[
                { value: '', label: t('history.filters.all') },
                ...HISTORY_GROUPS.map((value) => ({ value, label: t(`history.groups.${value}`) })),
              ]}
            />
          </div>
          <div className='Health_Form_Field'>
            <label htmlFor='history-condition'>{t('history.filters.condition')}</label>
            <Global_Dropdown
              id='history-condition'
              value={conditionId}
              onChange={setConditionId}
              maxVisibleOptions={8}
              options={[{ value: '', label: t('history.filters.all') }, ...conditions.map(([value, label]) => ({ value, label }))]}
            />
          </div>
        </div>
      </section>

      {error && <div className='Health_empty'>{error}</div>}
      {!loading && !error && !shown.length && (
        <div className='Health_empty'>
          <span className='Health_empty_title'>{t(items.length ? 'history.noMatch' : 'history.emptyTitle')}</span>
          {!items.length && <span>{t('history.emptyText')}</span>}
        </div>
      )}

      {Object.entries(byYear)
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([itemsYear, yearItems]) => (
          <section key={itemsYear} className='Health_card'>
            <span className='Health_card_title'>{itemsYear}</span>
            <ol className='History_List'>
              {yearItems.map((item) => (
                <li key={`${item.kind}-${item.id}`}>
                  <button type='button' className='History_Item' onClick={() => navigate(historyPath(item))}>
                    <span className='History_Day'>{dayLabel(item.date)}</span>
                    <span className={`History_Dot ${groupOf(item.kind)}`} aria-hidden='true' />
                    <span className='History_Main'>
                      <strong>{title(item)}</strong>
                      {detail(item) && <small>{detail(item)}</small>}
                    </span>
                    {item.conditionName && <span className='History_Condition'>{item.conditionName}</span>}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}
    </div>
  );
};

export default History;
