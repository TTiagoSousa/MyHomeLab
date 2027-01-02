import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { ExamKind, ExamPayload, ExamStatus, ExtractedExam, MedicalExam } from '../../../../Hooks/Health/medicalTypes';
import { BODY_AREAS } from '../Diary/diaryFormat';
import { dateInput, timeInput } from '../Shared/healthFormat';
import Medical_Form_Card from './Medical_Form_Card';
import Medical_Link_Field from './Medical_Link_Field';
import { EXAM_KINDS, EXAM_STATUSES, isDay, textOrNull, todayInput } from './medicalFormat';
import { appointmentOptions, conditionOptions, illnessOptions, type MedicalLinkSources } from './medicalLinks';

interface Medical_Exam_Form_Props {
  exam: MedicalExam | null;
  draft: ExtractedExam | null;
  file: File | null;
  links: MedicalLinkSources;
  saving: boolean;
  onSave: (payload: ExamPayload, id: string | undefined, file: File | null) => Promise<string | null>;
  onClose: () => void;
}

const Medical_Exam_Form = ({ exam, draft, file, links, saving, onSave, onClose }: Medical_Exam_Form_Props) => {
  const { t } = useTranslation('health');
  const initial = exam ?? draft;
  const scheduled = exam?.scheduledAt ? new Date(exam.scheduledAt) : null;
  const [status, setStatus] = useState<ExamStatus>(exam?.status ?? 'DONE');
  const [date, setDate] = useState(initial?.date ?? todayInput());
  const [scheduledDay, setScheduledDay] = useState(scheduled ? dateInput(scheduled) : todayInput());
  const [scheduledTime, setScheduledTime] = useState(scheduled ? timeInput(scheduled) : '09:00');
  const [kind, setKind] = useState<ExamKind>(initial?.kind ?? 'OTHER');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [bodyPart, setBodyPart] = useState(initial?.bodyPart ?? '');
  const [bodyArea, setBodyArea] = useState(exam?.bodyArea ?? '');
  const [requestedBy, setRequestedBy] = useState(exam?.requestedBy ?? '');
  const [conditionId, setConditionId] = useState(exam?.conditionId ?? '');
  const [illnessId, setIllnessId] = useState(exam?.illnessId ?? '');
  const [appointmentId, setAppointmentId] = useState(exam?.appointmentId ?? '');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [findings, setFindings] = useState(initial?.findings ?? '');
  const [pdf, setPdf] = useState<File | null>(file);
  const [error, setError] = useState('');

  const scheduledAt = new Date(`${scheduledDay}T${scheduledTime}`);
  const validWhen =
    status === 'DONE' ? isDay(date) : status === 'SCHEDULED' ? !Number.isNaN(scheduledAt.getTime()) : true;
  const canSave = validWhen && title.trim().length > 0;
  const formTitle = exam ? t('medical.exams.editTitle') : draft ? t('medical.exams.reviewTitle') : t('medical.exams.addTitle');

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      {
        status,
        date: status === 'DONE' ? date : null,
        scheduledAt: status === 'SCHEDULED' ? scheduledAt.toISOString() : null,
        kind,
        title: title.trim(),
        bodyPart: textOrNull(bodyPart),
        bodyArea: bodyArea || null,
        requestedBy: textOrNull(requestedBy),
        appointmentId: appointmentId || null,
        conditionId: conditionId || null,
        illnessId: illnessId || null,
        findings: textOrNull(findings),
        summary: textOrNull(summary),
      },
      exam?.id,
      pdf,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={formTitle}
      description={draft ? t('medical.exams.reviewHint') : undefined}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Diary_Kinds' role='radiogroup' aria-label={t('medical.exams.statusLabel')}>
        {EXAM_STATUSES.map((option) => (
          <button
            key={option}
            type='button'
            role='radio'
            aria-checked={status === option}
            className={status === option ? 'active' : ''}
            onClick={() => setStatus(option)}
          >
            {t(`medical.exams.statuses.${option}`)}
          </button>
        ))}
      </div>

      <div className='Health_Form medical'>
        {status === 'DONE' && (
          <div className='Health_Form_Field'>
            <label htmlFor='exam-date'>{t('medical.fields.date')}</label>
            <Global_Input id='exam-date' type='date' value={date ?? ''} onChange={(e) => setDate(e.target.value)} />
          </div>
        )}
        {status === 'SCHEDULED' && (
          <>
            <div className='Health_Form_Field'>
              <label htmlFor='exam-scheduled-day'>{t('medical.exams.scheduledDay')}</label>
              <Global_Input id='exam-scheduled-day' type='date' value={scheduledDay} onChange={(e) => setScheduledDay(e.target.value)} />
            </div>
            <div className='Health_Form_Field'>
              <label htmlFor='exam-scheduled-time'>{t('medical.fields.time')}</label>
              <Global_Input id='exam-scheduled-time' type='time' value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} />
            </div>
          </>
        )}
        <div className='Health_Form_Field'>
          <label htmlFor='exam-kind'>{t('medical.fields.examKind')}</label>
          <Global_Dropdown
            id='exam-kind'
            value={kind}
            onChange={(value) => setKind(value as ExamKind)}
            maxVisibleOptions={7}
            options={EXAM_KINDS.map((option) => ({ value: option, label: t(`medical.examKinds.${option}`) }))}
          />
        </div>
        <div className='Health_Form_Field wide'>
          <label htmlFor='exam-title'>{t('medical.fields.examTitle')}</label>
          <Global_Input
            id='exam-title'
            value={title}
            maxLength={160}
            placeholder={t('medical.exams.titlePlaceholder')}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='exam-body-area'>{t('medical.exams.bodyArea')}</label>
          <Global_Dropdown
            id='exam-body-area'
            value={bodyArea}
            onChange={setBodyArea}
            maxVisibleOptions={8}
            options={[
              { value: '', label: t('medical.links.none') },
              ...BODY_AREAS.map((area) => ({ value: area, label: t(`diary.areas.${area}`) })),
            ]}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='exam-body-part'>{t('medical.fields.bodyPart')}</label>
          <Global_Input
            id='exam-body-part'
            value={bodyPart}
            maxLength={120}
            placeholder={t('medical.exams.bodyPartPlaceholder')}
            onChange={(e) => setBodyPart(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='exam-requested-by'>{t('medical.exams.requestedBy')}</label>
          <Global_Input
            id='exam-requested-by'
            value={requestedBy}
            maxLength={120}
            placeholder={t('medical.exams.requestedByPlaceholder')}
            onChange={(e) => setRequestedBy(e.target.value)}
          />
        </div>
        <Medical_Link_Field
          id='exam-appointment'
          label={t('medical.links.appointment')}
          value={appointmentId}
          options={appointmentOptions(t, links)}
          onChange={setAppointmentId}
        />
        <Medical_Link_Field
          id='exam-condition'
          label={t('medical.links.condition')}
          value={conditionId}
          options={conditionOptions(t, links)}
          onChange={setConditionId}
        />
        <Medical_Link_Field
          id='exam-illness'
          label={t('medical.links.illness')}
          value={illnessId}
          options={illnessOptions(links)}
          onChange={setIllnessId}
        />
      </div>

      {status === 'DONE' && (
        <>
          <div className='Health_Form_Field'>
            <label htmlFor='exam-summary'>{t('medical.fields.summary')}</label>
            <textarea
              id='exam-summary'
              className='Diary_Text'
              rows={3}
              maxLength={6000}
              value={summary}
              placeholder={t('medical.exams.summaryPlaceholder')}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>

          <div className='Health_Form_Field'>
            <label htmlFor='exam-findings'>{t('medical.fields.findings')}</label>
            <textarea
              id='exam-findings'
              className='Diary_Text'
              rows={5}
              maxLength={6000}
              value={findings}
              placeholder={t('medical.exams.findingsPlaceholder')}
              onChange={(e) => setFindings(e.target.value)}
            />
          </div>

          <div className='Medical_File'>
            <label className='Health_see_all'>
              {pdf || exam?.hasPdf ? t('medical.exams.replacePdf') : t('medical.exams.attachPdf')}
              <input type='file' accept='application/pdf' hidden onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
            </label>
            <span>{pdf?.name ?? (exam?.hasPdf ? exam.fileName ?? t('medical.exams.hasPdf') : t('medical.exams.noPdf'))}</span>
          </div>
        </>
      )}
      <p className='Medical_Hint'>{t('medical.exams.imagesHint')}</p>
    </Medical_Form_Card>
  );
};

export default Medical_Exam_Form;
