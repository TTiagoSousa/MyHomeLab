import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WeightEntry } from '../../../../Hooks/Health/healthTypes';
import Health_Table_Head from '../Shared/Health_Table_Head';
import { formatDay, localClock } from '../Shared/healthFormat';
import { changeClass, formatKg, formatKgChange } from './weightFormat';
import { COMPOSITION_METRICS, formatField } from '../Metrics/metricCatalog';
import Confirm_Button from '../../../../Components/Buttons/Confirm_Button/Confirm_Button';
import Pagination from '../../../../Components/Pagination/Pagination';
import { pageOf } from '../../../../Components/Pagination/pageOf';

interface Weight_Entries_Panel_Props {
  entries: WeightEntry[];
  onRemove: (id: string) => void;
}

const compositionCount = (entry: WeightEntry) => COMPOSITION_METRICS.filter((field) => entry[field] != null).length;

const Weight_Entries_Panel = ({ entries, onRemove }: Weight_Entries_Panel_Props) => {
  const { t } = useTranslation('health');
  const [openId, setOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const shown = pageOf(entries, page);

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('weight.entries', { count: entries.length })}</span>
          <p className='Health_card_description'>{t('weight.entriesDescription')}</p>
        </div>
      </div>

      <div className='Health_Table weight'>
        <Health_Table_Head
          columns={[
            { key: 'date', label: t('weight.columns.date') },
            { key: 'weight', label: t('weight.columns.weight') },
            { key: 'change', label: t('weight.columns.change') },
            { key: 'device', label: t('bodyMetrics.columns.device'), optional: true },
            { key: 'composition', label: t('weight.columns.composition'), optional: true },
            { key: 'actions', label: t('weight.columns.actions') },
          ]}
        />
        <div className='Health_Table_Body'>
          {shown.items.map((entry) => (
            <Fragment key={entry.id}>
            <div className='Health_Table_Row static'>
              <button
                type='button'
                className='Health_Table_Day Weight_Entry_Toggle'
                aria-expanded={openId === entry.id}
                disabled={!compositionCount(entry)}
                onClick={() => setOpenId(openId === entry.id ? null : entry.id)}
              >
                {compositionCount(entry) > 0 && <span aria-hidden='true'>{openId === entry.id ? '▾' : '▸'}</span>}
                {formatDay(entry.day)} · {localClock(entry.measuredAt, entry.timeZone)}
              </button>
              <span className='Health_Table_Strong'>{formatKg(entry.weightKg)}</span>
              <span className={`Health_Change ${changeClass(entry.changeKg)}`}>{formatKgChange(entry.changeKg)}</span>
              <span className='Health_Table_Optional'>{entry.device ?? entry.source ?? '—'}</span>
              <span className='Health_Table_Optional'>{compositionCount(entry) ? t('weight.compositionCount', { count: compositionCount(entry) }) : '—'}</span>
              <span className='Health_Table_Actions'>
                <Confirm_Button className='Health_see_all danger' label={t('weight.remove')} confirmLabel={t('weight.confirmRemove')} onConfirm={() => onRemove(entry.id)} />
              </span>
            </div>
            {openId === entry.id && (
              <ul className='Weight_Entry_Values' aria-label={t('weight.measurementValues')}>
                {COMPOSITION_METRICS.filter((field) => entry[field] != null).map((field) => (
                  <li key={field}>
                    <span>{t(`bodyMetrics.names.${field}`)}</span>
                    <strong>{formatField(field, entry[field])}</strong>
                  </li>
                ))}
              </ul>
            )}
            </Fragment>
          ))}
        </div>
      </div>
      <Pagination page={shown.current} pages={shown.pages} total={entries.length} onPage={setPage} />
    </section>
  );
};

export default Weight_Entries_Panel;
