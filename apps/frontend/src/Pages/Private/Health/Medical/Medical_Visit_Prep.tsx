import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVisitPrep } from '../../../../Hooks/Health/useVisitPrep';
import { areaLabelKey } from '../Diary/diaryFormat';
import { dateInput, timeInput } from '../Shared/healthFormat';
import { formatDate } from './medicalFormat';

interface Medical_Visit_Prep_Props {
  appointmentId: string;
  onClose: () => void;
}

const Medical_Visit_Prep = ({ appointmentId, onClose }: Medical_Visit_Prep_Props) => {
  const { t } = useTranslation('health');
  const { prep, loading, error } = useVisitPrep(appointmentId);
  const cardRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const print = () => {
    const page = window.open('', '_blank');
    if (!page || !bodyRef.current) return;
    page.document.title = t('medical.prep.title');
    const style = page.document.createElement('style');
    style.textContent =
      'body{font-family:system-ui,sans-serif;margin:32px;color:#111;line-height:1.45}h3{margin:20px 0 6px;font-size:15px}ul{margin:0;padding-left:18px}li{margin:3px 0}small{color:#555}button{display:none}';
    page.document.head.appendChild(style);
    page.document.body.innerHTML = `<h2>${t('medical.prep.title')}</h2>${bodyRef.current.innerHTML}`;
    page.print();
  };

  const at = prep ? new Date(prep.appointment.at) : null;

  return (
    <section ref={cardRef} className='Health_card Medical_Form Medical_Prep'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('medical.prep.title')}</span>
          <p className='Health_card_description'>{t('medical.prep.description')}</p>
        </div>
      </div>

      {loading && <p className='Health_card_description'>{t('medical.prep.loading')}</p>}
      {error && <p className='Health_Form_Error'>{error}</p>}

      {prep && at && (
        <div ref={bodyRef} className='Medical_Prep_Body'>
          <p className='Medical_Prep_Lead'>
            <b>
              {t(`medical.specialties.${prep.appointment.specialty}`)} · {formatDate(dateInput(at))} · {timeInput(at)}
            </b>
            {prep.appointment.doctor && <span> · {prep.appointment.doctor}</span>}
            <br />
            <small>
              {prep.sinceSource === 'PREVIOUS_VISIT'
                ? t('medical.prep.sincePrevious', { date: formatDate(prep.since) })
                : t('medical.prep.sinceDefault', { date: formatDate(prep.since) })}
            </small>
          </p>

          {prep.appointment.reason && (
            <>
              <h3>{t('medical.fields.reason')}</h3>
              <p>{prep.appointment.reason}</p>
            </>
          )}

          {prep.previous?.notes && (
            <>
              <h3>{t('medical.prep.lastTime')}</h3>
              <p>{prep.previous.notes}</p>
            </>
          )}

          <h3>{t('medical.prep.complaints')}</h3>
          {prep.complaints.length ? (
            <ul>
              {prep.complaints.map((complaint) => (
                <li key={`${complaint.kind}-${complaint.bodyArea ?? ''}`}>
                  <b>
                    {t(`diary.kinds.${complaint.kind}`)}
                    {complaint.bodyArea && ` · ${t(areaLabelKey(complaint.kind, complaint.bodyArea))}`}
                  </b>{' '}
                  {t('medical.prep.complaintStats', {
                    count: complaint.count,
                    first: formatDate(complaint.first),
                    last: formatDate(complaint.last),
                  })}
                  {complaint.maxIntensity != null && ` · ${t('medical.prep.maxIntensity', { value: complaint.maxIntensity })}`}
                  {complaint.triggers.length > 0 && ` · ${t('medical.prep.triggers', { list: complaint.triggers.join(', ') })}`}
                  {complaint.texts.length > 0 && (
                    <ul>
                      {complaint.texts.map((text) => (
                        <li key={text}>
                          <small>{text}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('medical.prep.noComplaints')}</p>
          )}

          <h3>{t('medical.prep.medications')}</h3>
          {prep.medications.length ? (
            <ul>
              {prep.medications.map((medication) => (
                <li key={medication.name}>
                  <b>{medication.name}</b>
                  {[
                    medication.dose,
                    medication.asNeeded ? t('medical.prep.asNeeded') : medication.times.join(', '),
                    medication.forCondition,
                  ]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)
                    .join('')}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('medical.prep.noMedications')}</p>
          )}

          {prep.exams.length > 0 && (
            <>
              <h3>{t('medical.prep.exams')}</h3>
              <ul>
                {prep.exams.map((exam, index) => (
                  <li key={`${exam.title}-${index}`}>
                    <b>{exam.title}</b> · {t(`medical.exams.statuses.${exam.status}`)}
                    {exam.date && ` · ${formatDate(exam.date)}`}
                    {exam.summary && (
                      <>
                        <br />
                        <small>{exam.summary}</small>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {prep.labs.length > 0 && (
            <>
              <h3>{t('medical.prep.labs')}</h3>
              <ul>
                {prep.labs.map((report) => (
                  <li key={report.day}>
                    <b>{formatDate(report.day)}</b>
                    {report.lab && ` · ${report.lab}`}:{' '}
                    {report.outOfRange
                      .map((result) => `${result.name} ${result.valueText ?? result.value ?? ''}${result.unit ? ` ${result.unit}` : ''} (${t(`labs.flags.${result.flag}`)})`)
                      .join('; ')}
                  </li>
                ))}
              </ul>
            </>
          )}

          {prep.illnesses.length > 0 && (
            <>
              <h3>{t('medical.prep.illnesses')}</h3>
              <ul>
                {prep.illnesses.map((illness) => (
                  <li key={`${illness.name}-${illness.start}`}>
                    <b>{illness.name}</b> · {formatDate(illness.start)}
                    {illness.end ? ` – ${formatDate(illness.end)}` : ` · ${t('medical.prep.ongoing')}`}
                    {illness.symptoms && ` · ${illness.symptoms}`}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3>{t('medical.prep.questions')}</h3>
          <p>
            <small>{t('medical.prep.questionsHint')}</small>
          </p>
        </div>
      )}

      <div className='Diary_Actions'>
        <button type='button' className='Health_see_all' onClick={onClose}>
          {t('medical.prep.close')}
        </button>
        <button type='button' className='Health_Form_Save' disabled={!prep} onClick={print}>
          {t('medical.prep.print')}
        </button>
      </div>
    </section>
  );
};

export default Medical_Visit_Prep;
