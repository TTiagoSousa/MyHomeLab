import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { BASE_URL } from '../../../../config/urls';
import { End_Points } from '../../../../Service/endPoints';
import type { MedicalExam } from '../../../../Hooks/Health/medicalTypes';
import { dateLocale } from '../../../../i18n';
import Health_Files from '../../../../Components/Health/Health_Files/Health_Files';
import Medical_Item_Actions from './Medical_Item_Actions';
import { formatDate } from './medicalFormat';
import type { MedicalLinkSources } from './medicalLinks';

interface Medical_Exam_Item_Props {
  exam: MedicalExam;
  links: MedicalLinkSources;
  onEdit: () => void;
  onRemove: () => void;
  onFilesChange: () => void;
}

const Medical_Exam_Item = ({ exam, links, onEdit, onRemove, onFilesChange }: Medical_Exam_Item_Props) => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const condition = links.conditions.find((item) => item.id === exam.conditionId);
  const illness = links.illnesses.find((item) => item.id === exam.illnessId);
  const when =
    exam.status === 'DONE' && exam.date
      ? formatDate(exam.date)
      : exam.status === 'SCHEDULED' && exam.scheduledAt
        ? new Date(exam.scheduledAt).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' })
        : t('medical.exams.statuses.REQUESTED');

  return (
    <div className={`Diary_Entry Medical_Entry exam-${exam.status.toLowerCase()}`}>
      <div className='Diary_Entry_Head'>
        <em>{when}</em>
        <span className='Medical_Badge'>{t(`medical.examKinds.${exam.kind}`)}</span>
        {exam.status !== 'DONE' && <span className='Medical_Badge status'>{t(`medical.exams.statuses.${exam.status}`)}</span>}
        <span className='Diary_Kind'>{exam.title}</span>
        {(exam.bodyArea || exam.bodyPart) && (
          <span>{[exam.bodyArea ? t(`diary.areas.${exam.bodyArea}`) : null, exam.bodyPart].filter(Boolean).join(' · ')}</span>
        )}
        <Medical_Item_Actions onEdit={onEdit} onRemove={onRemove}>
          {exam.hasPdf && (
            <a
              className='Health_see_all'
              href={`${BASE_URL}${End_Points.Health_Medical_Exam_Pdf_Endpoint(exam.id)}`}
              target='_blank'
              rel='noreferrer'
            >
              {t('medical.exams.openPdf')}
            </a>
          )}
        </Medical_Item_Actions>
      </div>
      {(condition || illness || exam.requestedBy) && (
        <p className='Medical_Links'>
          {exam.requestedBy && <span>{t('medical.exams.requestedByValue', { name: exam.requestedBy })}</span>}
          {condition && (
            <button type='button' onClick={() => navigate(`/MyHomeLab/Health/Problems/${condition.id}`)}>
              {condition.name}
            </button>
          )}
          {illness && <span>{illness.name}</span>}
        </p>
      )}
      {exam.summary && <p>{exam.summary}</p>}
      {exam.findings && (
        <details className='Medical_Findings'>
          <summary>{t('medical.exams.showFindings')}</summary>
          <p>{exam.findings}</p>
        </details>
      )}
      <Health_Files owner='exam' ownerId={exam.id} files={exam.files} onChange={onFilesChange} />
    </div>
  );
};

export default Medical_Exam_Item;
