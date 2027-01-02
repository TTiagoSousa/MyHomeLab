import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type {
  HealthCondition,
  HealthDocument,
  HealthDocumentKind,
  HealthDocumentPayload,
  HealthDocumentRead,
} from '../../../../Hooks/Health/healthTypes';
import { DOCUMENT_KINDS } from './documentFormat';
import Medical_Form_Card from '../Medical/Medical_Form_Card';
import { isDay, textOrNull, todayInput } from '../Medical/medicalFormat';

interface Document_Form_Props {
  document: HealthDocument | null;
  draft: HealthDocumentRead | null;
  file: File | null;
  conditions: HealthCondition[];
  saving: boolean;
  onSave: (payload: HealthDocumentPayload, id: string | undefined, file: File | null) => Promise<string | null>;
  onClose: () => void;
}

const kindOf = (value: string | undefined): HealthDocumentKind =>
  DOCUMENT_KINDS.includes(value as HealthDocumentKind) ? (value as HealthDocumentKind) : 'OTHER';

const Document_Form = ({ document, draft, file, conditions, saving, onSave, onClose }: Document_Form_Props) => {
  const { t } = useTranslation('health');
  const initial = document ?? draft;
  const [kind, setKind] = useState<HealthDocumentKind>(kindOf(initial?.kind));
  const [date, setDate] = useState(initial?.date ?? todayInput());
  const [title, setTitle] = useState(initial?.title ?? '');
  const [issuer, setIssuer] = useState(initial?.issuer ?? '');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [notes, setNotes] = useState(document?.notes ?? '');
  const [conditionId, setConditionId] = useState(initial?.conditionId ?? '');
  const [attached, setAttached] = useState<File | null>(file);
  const [error, setError] = useState('');

  const canSave = isDay(date) && title.trim().length > 0;
  const formTitle = document ? t('documents.form.editTitle') : draft ? t('documents.form.reviewTitle') : t('documents.form.addTitle');

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      {
        kind,
        date,
        title: title.trim(),
        issuer: textOrNull(issuer),
        summary: textOrNull(summary),
        notes: textOrNull(notes),
        conditionId: conditionId || null,
      },
      document?.id,
      attached,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={formTitle}
      description={draft ? t('documents.form.reviewHint') : undefined}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='document-kind'>{t('documents.form.kind')}</label>
          <Global_Dropdown
            id='document-kind'
            value={kind}
            searchable={false}
            onChange={(value) => setKind(value as HealthDocumentKind)}
            options={DOCUMENT_KINDS.map((option) => ({ value: option, label: t(`documents.kinds.${option}`) }))}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='document-date'>{t('medical.fields.date')}</label>
          <Global_Input id='document-date' type='date' value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className='Health_Form_Field wide'>
          <label htmlFor='document-title'>{t('documents.form.title')}</label>
          <Global_Input
            id='document-title'
            value={title}
            maxLength={200}
            placeholder={t('documents.form.titlePlaceholder')}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='document-issuer'>{t('documents.form.issuer')}</label>
          <Global_Input id='document-issuer' value={issuer} maxLength={200} onChange={(e) => setIssuer(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='document-condition'>{t('documents.form.condition')}</label>
          <Global_Dropdown
            id='document-condition'
            value={conditionId}
            maxVisibleOptions={8}
            onChange={setConditionId}
            options={[
              { value: '', label: t('medical.links.none') },
              ...conditions.map((condition) => ({ value: condition.id, label: condition.name })),
            ]}
          />
        </div>
        <div className='Health_Form_Field wide'>
          <label htmlFor='document-summary'>{t('documents.form.summary')}</label>
          <textarea id='document-summary' rows={3} maxLength={4000} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </div>
        <div className='Health_Form_Field wide'>
          <label htmlFor='document-notes'>{t('documents.form.notes')}</label>
          <textarea id='document-notes' rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className='Health_Form_Field wide'>
          <label htmlFor='document-file'>{t('documents.form.file')}</label>
          <input
            id='document-file'
            type='file'
            accept='application/pdf,image/jpeg,image/png,image/webp'
            onChange={(e) => setAttached(e.target.files?.[0] ?? null)}
          />
          <small className='Health_card_description'>
            {attached ? attached.name : document?.fileName ? t('documents.form.keepFile', { name: document.fileName }) : t('documents.form.noFile')}
          </small>
        </div>
      </div>
    </Medical_Form_Card>
  );
};

export default Document_Form;
