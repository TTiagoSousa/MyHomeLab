import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import type { ContactLensCycle, ContactLensPayload } from '../../../../Hooks/Health/medicalTypes';
import Medical_Form_Card from './Medical_Form_Card';
import Medical_Quick_Options from './Medical_Quick_Options';
import { LENS_CYCLES, isDay, textOrNull, todayInput } from './medicalFormat';

interface Medical_Lens_Form_Props {
  lens: ContactLensCycle | null;
  defaults: ContactLensCycle | null;
  saving: boolean;
  onSave: (payload: ContactLensPayload, id?: string) => Promise<string | null>;
  onClose: () => void;
}

const Medical_Lens_Form = ({ lens, defaults, saving, onSave, onClose }: Medical_Lens_Form_Props) => {
  const { t } = useTranslation('health');
  const [startDate, setStartDate] = useState(lens?.startDate ?? todayInput());
  const [replaceDays, setReplaceDays] = useState(String(lens?.replaceDays ?? defaults?.replaceDays ?? 30));
  const [brand, setBrand] = useState(lens?.brand ?? defaults?.brand ?? '');
  const [notes, setNotes] = useState(lens?.notes ?? '');
  const [error, setError] = useState('');

  const days = Number(replaceDays);
  const canSave = isDay(startDate) && Number.isInteger(days) && days >= 1 && days <= 365;

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      { startDate, replaceDays: days, brand: textOrNull(brand), notes: textOrNull(notes) },
      lens?.id,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={lens ? t('medical.lenses.editTitle') : t('medical.lenses.addTitle')}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='lens-start'>{t('medical.lenses.startDate')}</label>
          <Global_Input id='lens-start' type='date' value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='lens-days'>{t('medical.lenses.replaceDays')}</label>
          <Global_Input
            id='lens-days'
            type='number'
            min='1'
            max='365'
            value={replaceDays}
            onChange={(e) => setReplaceDays(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='lens-brand'>{t('medical.lenses.brand')}</label>
          <Global_Input
            id='lens-brand'
            value={brand}
            maxLength={120}
            placeholder={t('medical.lenses.brandPlaceholder')}
            onChange={(e) => setBrand(e.target.value)}
          />
        </div>
      </div>

      <Medical_Quick_Options
        onPick={setReplaceDays}
        options={LENS_CYCLES.map((cycle) => ({ label: t('medical.lenses.cycle', { count: cycle }), value: String(cycle) }))}
      />

      <div className='Health_Form_Field'>
        <label htmlFor='lens-notes'>{t('medical.fields.notes')}</label>
        <textarea
          id='lens-notes'
          className='Diary_Text'
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
    </Medical_Form_Card>
  );
};

export default Medical_Lens_Form;
