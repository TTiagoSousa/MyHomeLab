import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import type { VisionKind, VisionPayload, VisionPrescription } from '../../../../Hooks/Health/medicalTypes';
import Medical_Form_Card from './Medical_Form_Card';
import { VISION_KINDS, decimalInput, isDay, parseDecimal, textOrNull, todayInput } from './medicalFormat';

interface Medical_Vision_Form_Props {
  vision: VisionPrescription | null;
  saving: boolean;
  onSave: (payload: VisionPayload, id?: string) => Promise<string | null>;
  onClose: () => void;
}

const NUMBER_FIELDS = [
  'rightSphere',
  'rightCylinder',
  'rightAxis',
  'leftSphere',
  'leftCylinder',
  'leftAxis',
  'addition',
  'pupillaryMm',
] as const;

type NumberField = (typeof NUMBER_FIELDS)[number];

const EYES = [
  { eye: 'right', fields: ['rightSphere', 'rightCylinder', 'rightAxis'] },
  { eye: 'left', fields: ['leftSphere', 'leftCylinder', 'leftAxis'] },
] as const;

const fieldLabel: Record<NumberField, string> = {
  rightSphere: 'sphere',
  rightCylinder: 'cylinder',
  rightAxis: 'axis',
  leftSphere: 'sphere',
  leftCylinder: 'cylinder',
  leftAxis: 'axis',
  addition: 'addition',
  pupillaryMm: 'pupillary',
};

const Medical_Vision_Form = ({ vision, saving, onSave, onClose }: Medical_Vision_Form_Props) => {
  const { t } = useTranslation('health');
  const [date, setDate] = useState(vision?.date ?? todayInput());
  const [kind, setKind] = useState<VisionKind>(vision?.kind ?? 'GLASSES');
  const [values, setValues] = useState<Record<NumberField, string>>(
    () => Object.fromEntries(NUMBER_FIELDS.map((field) => [field, decimalInput(vision?.[field] ?? null)])) as Record<NumberField, string>,
  );
  const [notes, setNotes] = useState(vision?.notes ?? '');
  const [error, setError] = useState('');

  const parsed = Object.fromEntries(NUMBER_FIELDS.map((field) => [field, parseDecimal(values[field])])) as Record<
    NumberField,
    number | null
  >;
  const numbersValid = NUMBER_FIELDS.every((field) => !Number.isNaN(parsed[field]));
  const canSave = isDay(date) && numbersValid;

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave({ date, kind, ...parsed, notes: textOrNull(notes) }, vision?.id);
    if (failure) setError(failure);
    else onClose();
  };

  const numberInput = (field: NumberField) => (
    <div className='Health_Form_Field' key={field}>
      <label htmlFor={`vision-${field}`}>{t(`medical.vision.fields.${fieldLabel[field]}`)}</label>
      <Global_Input
        id={`vision-${field}`}
        value={values[field]}
        maxLength={7}
        placeholder={t(`medical.vision.placeholders.${fieldLabel[field]}`)}
        onChange={(e) => setValues({ ...values, [field]: e.target.value })}
      />
    </div>
  );

  return (
    <Medical_Form_Card
      title={vision ? t('medical.vision.editTitle') : t('medical.vision.addTitle')}
      description={t('medical.vision.formDescription')}
      error={error || (numbersValid ? '' : t('medical.vision.invalidNumber'))}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Diary_Kinds'>
        {VISION_KINDS.map((option) => (
          <button key={option} type='button' className={option === kind ? 'active' : ''} onClick={() => setKind(option)}>
            {t(`medical.vision.kinds.${option}`)}
          </button>
        ))}
      </div>

      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='vision-date'>{t('medical.fields.date')}</label>
          <Global_Input id='vision-date' type='date' value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {numberInput('addition')}
        {numberInput('pupillaryMm')}
      </div>

      {EYES.map(({ eye, fields }) => (
        <div key={eye} className='Diary_Day'>
          <span className='Diary_Day_Label'>{t(`medical.vision.eyes.${eye}`)}</span>
          <div className='Health_Form medical'>{fields.map((field) => numberInput(field))}</div>
        </div>
      ))}

      <div className='Health_Form_Field'>
        <label htmlFor='vision-notes'>{t('medical.fields.notes')}</label>
        <textarea
          id='vision-notes'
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

export default Medical_Vision_Form;
