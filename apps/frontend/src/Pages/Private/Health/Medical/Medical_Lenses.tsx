import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ContactLensCycle, ContactLensPayload } from '../../../../Hooks/Health/medicalTypes';
import Health_Stat from '../Shared/Health_Stat';
import Medical_Item_Actions from './Medical_Item_Actions';
import Medical_Lens_Form from './Medical_Lens_Form';
import Medical_Section from './Medical_Section';
import { daysBetween, formatDate, formatShortDate, todayInput } from './medicalFormat';

interface Medical_Lenses_Props {
  lenses: ContactLensCycle[];
  saving: boolean;
  onSave: (payload: ContactLensPayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
}

type Editing = { lens: ContactLensCycle | null } | null;

const Medical_Lenses = ({ lenses, saving, onSave, onRemove }: Medical_Lenses_Props) => {
  const { t } = useTranslation('health');
  const [editing, setEditing] = useState<Editing>(null);
  const today = todayInput();
  const current = lenses[0] ?? null;
  const daysLeft = current ? daysBetween(today, current.replaceOn) : 0;

  const handleReplacedToday = () => {
    if (!current) return;
    void onSave({ startDate: today, replaceDays: current.replaceDays, brand: current.brand, notes: null });
  };

  return (
    <>
      {editing && (
        <Medical_Lens_Form
          key={editing.lens?.id ?? 'new'}
          lens={editing.lens}
          defaults={current}
          saving={saving}
          onSave={onSave}
          onClose={() => setEditing(null)}
        />
      )}

      <Medical_Section
        title={t('medical.lenses.title')}
        description={t('medical.lenses.description')}
        actionLabel={t('medical.lenses.add')}
        onAction={() => setEditing({ lens: null })}
      >
        {current ? (
          <>
            <div className='Health_Stats columns-4'>
              <Health_Stat
                label={t('medical.lenses.replaceOn')}
                value={formatShortDate(current.replaceOn)}
                highlight={daysLeft <= 0}
              />
              <Health_Stat
                label={t('medical.lenses.daysLeft')}
                value={String(Math.max(daysLeft, 0))}
                sub={daysLeft < 0 ? t('medical.lenses.overdue', { count: -daysLeft }) : daysLeft === 0 ? t('medical.lenses.today') : undefined}
                highlight={daysLeft <= 0}
              />
              <Health_Stat label={t('medical.lenses.cycleLabel')} value={t('medical.lenses.cycle', { count: current.replaceDays })} />
              <Health_Stat label={t('medical.lenses.brand')} value={current.brand ?? '—'} />
            </div>

            <div className='Diary_Actions'>
              <button type='button' className='Health_Form_Save' disabled={saving} onClick={handleReplacedToday}>
                {t('medical.lenses.replacedToday')}
              </button>
            </div>

            <div className='Diary_Day'>
              <span className='Diary_Day_Label'>{t('medical.lenses.history')}</span>
              {lenses.map((lens) => (
                <div key={lens.id} className='Diary_Entry Medical_Entry'>
                  <div className='Diary_Entry_Head'>
                    <em>
                      {formatDate(lens.startDate)} → {formatDate(lens.replaceOn)}
                    </em>
                    <span className='Diary_Kind'>{t('medical.lenses.cycle', { count: lens.replaceDays })}</span>
                    {lens.brand && <span>{lens.brand}</span>}
                    <Medical_Item_Actions onEdit={() => setEditing({ lens })} onRemove={() => onRemove(lens.id)} />
                  </div>
                  {lens.notes && <p>{lens.notes}</p>}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className='Health_empty'>{t('medical.lenses.empty')}</div>
        )}
      </Medical_Section>
    </>
  );
};

export default Medical_Lenses;
