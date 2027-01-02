import { useTranslation } from 'react-i18next';
import type { LabTable, LabTableValue } from '../../../../Hooks/Health/healthTypes';
import Tooltip from '../../../../Components/Tooltip/Tooltip';
import { formatDay } from '../Shared/healthFormat';
import { labName, labNumber } from './labFormat';

interface Lab_Table_Props {
  table: LabTable;
  onOpen: (key: string) => void;
}

const FLAG_MARK: Record<string, string> = { LOW: '↓', HIGH: '↑', ABNORMAL: '!' };

const cellText = (cell: LabTableValue | undefined) => {
  if (!cell) return '—';
  if (cell.value != null) return labNumber(cell.value);
  return cell.valueText ?? '—';
};

const Lab_Table = ({ table, onOpen }: Lab_Table_Props) => {
  const { t } = useTranslation('health');
  const columns = table.reports;

  return (
    <div className='Lab_Table_Groups'>
      {table.groups.map((group) => {
        const out = group.rows.filter((row) => columns[0] && row.values[columns[0].id]?.flag).length;
        return (
          <section key={group.name} className='Health_card'>
            <div className='Health_card_head'>
              <div>
                <span className='Health_card_title'>{group.name}</span>
                <p className='Health_card_description'>
                  {t('labs.categoryCount', { count: group.rows.length })}
                  {out > 0 && <span className='Lab_Out'> · {t('labs.table.outLatest', { count: out })}</span>}
                </p>
              </div>
            </div>

            <div className='Lab_Table_Scroll'>
              <table className='Lab_Table'>
                <thead>
                  <tr>
                    <th scope='col' className='Lab_Table_Name'>{t('labs.table.parameter')}</th>
                    {columns.map((report) => (
                      <th key={report.id} scope='col' title={report.lab ?? undefined}>
                        {formatDay(report.date, false)}
                      </th>
                    ))}
                    <th scope='col' className='Lab_Table_Ref'>{t('labs.table.reference')}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => (
                    <tr key={row.key}>
                      <th scope='row' className='Lab_Table_Name'>
                        <span className='Lab_Table_Name_inner'>
                          <button type='button' className='Lab_Table_Open' onClick={() => onOpen(row.key)}>
                            {labName(t, row)}
                          </button>
                          <Tooltip text={row.info ?? t('labs.table.infoPending')}>
                            <span className={`Lab_Table_Info${row.info ? '' : ' pending'}`} aria-hidden='true'>
                              i
                            </span>
                          </Tooltip>
                        </span>
                      </th>
                      {columns.map((report) => {
                        const cell = row.values[report.id];
                        return (
                          <td key={report.id} className={cell?.flag ? 'flagged' : ''}>
                            {cellText(cell)}
                            {cell?.flag && (
                              <span className='Lab_Table_Mark' aria-label={t(`labs.flags.${cell.flag}`)}>
                                {' '}
                                {FLAG_MARK[cell.flag]}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className='Lab_Table_Ref'>
                        {row.refText ?? '—'}
                        {row.unit ? ` ${row.unit}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
};

export default Lab_Table;
