import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HealthFormField, HealthMetric, MetricPoint } from '../../../../Hooks/Health/healthTypes';
import Health_Table_Head from '../Shared/Health_Table_Head';
import { formatDay, localClock } from '../Shared/healthFormat';
import { changeClass } from '../Weight/weightFormat';
import { formatField, formatFieldChange, isTapeMetric } from './metricCatalog';
import Confirm_Button from '../../../../Components/Buttons/Confirm_Button/Confirm_Button';
import Pagination from '../../../../Components/Pagination/Pagination';
import { pageOf } from '../../../../Components/Pagination/pageOf';

interface Metric_Points_Panel_Props {
  metric: HealthMetric;
  points: MetricPoint[];
  onRemove: (id: string) => void;
}

const measurementFields = (point: MetricPoint) => Object.keys(point.measurement ?? {}) as HealthFormField[];

const Metric_Points_Panel = ({ metric, points, onRemove }: Metric_Points_Panel_Props) => {
  const { t } = useTranslation('health');
  const tape = isTapeMetric(metric);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = pageOf(points, page);

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('bodyMetrics.history', { count: points.length })}</span>
          <p className='Health_card_description'>{t(tape ? 'bodyMetrics.historyTape' : 'bodyMetrics.historyScale')}</p>
        </div>
      </div>

      <div className={`Health_Table metric${tape ? ' tape' : ''}`}>
        <Health_Table_Head
          columns={[
            { key: 'date', label: t('weight.columns.date') },
            { key: 'value', label: t('bodyMetrics.columns.value') },
            { key: 'change', label: t('weight.columns.change') },
            ...(tape
              ? []
              : [
                  { key: 'device', label: t('bodyMetrics.columns.device'), optional: true },
                  { key: 'measurement', label: t('bodyMetrics.columns.measurement'), optional: true },
                ]),
            { key: 'actions', label: t('weight.columns.actions') },
          ]}
        />
        <div className='Health_Table_Body'>
          {shown.items.map((point) => {
            const fields = measurementFields(point);
            const open = openId === point.id;
            return (
              <Fragment key={point.id}>
                <div className='Health_Table_Row static'>
                  <span className='Health_Table_Day'>
                    {tape ? formatDay(point.day) : `${formatDay(point.day)} · ${localClock(point.at, point.timeZone)}`}
                  </span>
                  <span className='Health_Table_Strong'>{formatField(metric, point.value)}</span>
                  <span className={`Health_Change ${changeClass(point.change)}`}>{formatFieldChange(metric, point.change)}</span>
                  {!tape && <span className='Health_Table_Optional'>{point.device ?? point.source ?? '—'}</span>}
                  {!tape && (
                    <span className='Health_Table_Optional'>
                      {fields.length > 1 ? (
                        <button
                          type='button'
                          className='Weight_Entry_Toggle'
                          aria-expanded={open}
                          onClick={() => setOpenId(open ? null : point.id)}
                        >
                          <span aria-hidden='true'>{open ? '▾' : '▸'}</span>
                          {t('bodyMetrics.measurementOf', { count: fields.length })}
                        </button>
                      ) : (
                        t('bodyMetrics.measurementSingle')
                      )}
                    </span>
                  )}
                  <span className='Health_Table_Actions'>
                    <Confirm_Button className='Health_see_all danger' label={t('weight.remove')} confirmLabel={t('weight.confirmRemove')} onConfirm={() => onRemove(point.id)} />
                  </span>
                </div>
                {open && (
                  <ul className='Weight_Entry_Values' aria-label={t('weight.measurementValues')}>
                    {fields.map((field) => (
                      <li key={field} className={field === metric ? 'current' : ''}>
                        <span>{field === 'weightKg' ? t('weight.columns.weight') : t(`bodyMetrics.names.${field}`)}</span>
                        <strong>{formatField(field, point.measurement?.[field])}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </Fragment>
            );
          })}
        </div>
      </div>
      <Pagination page={shown.current} pages={shown.pages} total={points.length} onPage={setPage} />
    </section>
  );
};

export default Metric_Points_Panel;
