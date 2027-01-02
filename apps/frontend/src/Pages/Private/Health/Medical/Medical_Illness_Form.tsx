import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import type { IllnessEpisode, IllnessPayload } from '../../../../Hooks/Health/medicalTypes';
import Medical_Form_Card from './Medical_Form_Card';
import Medical_Link_Field from './Medical_Link_Field';
import { conditionOptions, type MedicalLinkSources } from './medicalLinks';
import { isDay, textOrNull, todayInput } from './medicalFormat';

interface Medical_Illness_Form_Props {
  illness: IllnessEpisode | null;
  links: MedicalLinkSources;
  saving: boolean;
  onSave: (payload: IllnessPayload, id?: string) => Promise<string | null>;
  onClose: () => void;
}

const Medical_Illness_Form = ({ illness, links, saving, onSave, onClose }: Medical_Illness_Form_Props) => {
  const { t } = useTranslation('health');
  const [name, setName] = useState(illness?.name ?? '');
  const [startDate, setStartDate] = useState(illness?.startDate ?? todayInput());
  const [endDate, setEndDate] = useState(illness?.endDate ?? '');
  const [symptoms, setSymptoms] = useState(illness?.symptoms ?? '');
  const [medication, setMedication] = useState(illness?.medication ?? '');
  const [notes, setNotes] = useState(illness?.notes ?? '');
  const [conditionId, setConditionId] = useState(illness?.conditionId ?? '');
  const [error, setError] = useState('');

  const canSave = name.trim().length > 0 && isDay(startDate) && (!endDate || isDay(endDate));

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      {
        name: name.trim(),
        startDate,
        endDate: endDate || null,
        symptoms: textOrNull(symptoms),
        medication: textOrNull(medication),
        notes: textOrNull(notes),
        conditionId: conditionId || null,
      },
      illness?.id,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={illness ? t('medical.illnesses.editTitle') : t('medical.illnesses.addTitle')}
      description={t('medical.illnesses.formDescription')}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='illness-name'>{t('medical.fields.illness')}</label>
          <Global_Input
            id='illness-name'
            value={name}
            maxLength={120}
            placeholder={t('medical.illnesses.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
          <Medical_Link_Field
          id='illness-condition'
          label={t('medical.links.conditionOf')}
          value={conditionId}
          options={conditionOptions(t, links)}
          onChange={setConditionId}
        />
      </div>
        <div className='Health_Form_Field'>
          <label htmlFor='illness-start'>{t('medical.fields.startDate')}</label>
          <Global_Input id='illness-start' type='date' value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='illness-end'>{t('medical.fields.endDate')}</label>
          <Global_Input id='illness-end' type='date' value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>

      <div className='Health_Form_Field'>
        <label htmlFor='illness-symptoms'>{t('medical.fields.symptoms')}</label>
        <textarea
          id='illness-symptoms'
          className='Diary_Text'
          rows={2}
          maxLength={2000}
          value={symptoms}
          placeholder={t('medical.illnesses.symptomsPlaceholder')}
          onChange={(e) => setSymptoms(e.target.value)}
        />
      </div>
      <div className='Health_Form_Field'>
        <label htmlFor='illness-medication'>{t('medical.fields.medication')}</label>
        <textarea
          id='illness-medication'
          className='Diary_Text'
          rows={2}
          maxLength={2000}
          value={medication}
          placeholder={t('medical.illnesses.medicationPlaceholder')}
          onChange={(e) => setMedication(e.target.value)}
        />
      </div>
      <div className='Health_Form_Field'>
        <label htmlFor='illness-notes'>{t('medical.fields.notes')}</label>
        <textarea
          id='illness-notes'
          className='Diary_Text'
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <p className='Medical_Hint'>{t('medical.illnesses.endHint')}</p>
    </Medical_Form_Card>
  );
};

export default Medical_Illness_Form;
