import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import '../Medical/Medical.scss';
import './Problem.scss';
import { useHealthProblem } from '../../../../Hooks/Health/useHealthProblem';
import { dateLocale } from '../../../../i18n';
import Health_Files from '../../../../Components/Health/Health_Files/Health_Files';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import { formatDate, specialtyLabel } from '../Medical/medicalFormat';
import Problem_Intensity_Chart from './Problem_Intensity_Chart';
import { areaLabelKey } from '../Diary/diaryFormat';
import type { DiaryKind } from '../../../../Hooks/Health/healthTypes';

const Problem = () => {
  const { t } = useTranslation('health');
  const { problemId = '' } = useParams();
  const navigate = useNavigate();
  const { problem, loading, error, fetchProblem } = useHealthProblem(problemId);

  return (
    <div className='Health_Dashboard'>
      <Health_Dashboard_Header title={problem?.name ?? t('problem.title')} />

      {error && <div className='Health_empty'>{error}</div>}

      {!loading && problem && (
        <>
          <section className='Health_card Problem_Summary'>
            <div className='Problem_Tags'>
              <span className='Medical_Badge'>{t(`conditions.kinds.${problem.kind}`)}</span>
              <span className={`Medical_Badge status-${problem.status.toLowerCase()}`}>{t(`conditions.statuses.${problem.status}`)}</span>
              {problem.severity && <span className='Medical_Badge'>{t(`conditions.severities.${problem.severity}`)}</span>}
            </div>
            <p className='Problem_Dates'>
              {[
                problem.since ? t('conditions.since', { date: formatDate(problem.since) }) : null,
                problem.resolvedAt ? t('conditions.resolvedOn', { date: formatDate(problem.resolvedAt) }) : null,
              ]
                .filter(Boolean)
                .join(' · ') || t('problem.noDates')}
            </p>
            {problem.treatment && (
              <p className='Medical_Detail'>
                <span>{t('conditions.treatment')}</span>
                {problem.treatment}
              </p>
            )}
            {problem.notes && <p className='Health_Notes'>{problem.notes}</p>}
          </section>

          {problem.intensity.length > 1 && (
            <section className='Health_card'>
              <div className='Health_card_head'>
                <div>
                  <span className='Health_card_title'>{t('problem.intensityTitle')}</span>
                  <p className='Health_card_description'>{t('problem.intensityDescription')}</p>
                </div>
              </div>
              <Problem_Intensity_Chart name={t('problem.intensity')} points={problem.intensity} />
            </section>
          )}

          <div className='Problem_Grid'>
            <section className='Health_card'>
              <span className='Health_card_title'>{t('problem.diary', { count: problem.diary.length })}</span>
              {problem.diary.length ? (
                <ul className='Problem_List'>
                  {problem.diary.slice(0, 30).map((entry) => (
                    <li key={entry.id}>
                      <em>{formatDate(entry.day)}</em>
                      <span>
                        {t(`diary.kinds.${entry.kind}`)}
                        {entry.intensity !== null && ` · ${entry.intensity}/10`}
                        {entry.bodyArea && ` · ${t(areaLabelKey(entry.kind as DiaryKind, entry.bodyArea), { defaultValue: entry.bodyArea })}`}
                      </span>
                      {entry.text && <small>{entry.text}</small>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='Health_card_description'>{t('problem.diaryEmpty')}</p>
              )}
            </section>

            <section className='Health_card'>
              <span className='Health_card_title'>{t('problem.appointments', { count: problem.appointments.length })}</span>
              {problem.appointments.length ? (
                <ul className='Problem_List'>
                  {problem.appointments.map((appointment) => (
                    <li key={appointment.id}>
                      <em>{new Date(appointment.at).toLocaleDateString(dateLocale(), { dateStyle: 'medium' })}</em>
                      <span>
                        {specialtyLabel(t, appointment.specialty)}
                        {appointment.doctor && ` · ${appointment.doctor}`}
                      </span>
                      {(appointment.notes || appointment.reason) && <small>{appointment.notes ?? appointment.reason}</small>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='Health_card_description'>{t('problem.appointmentsEmpty')}</p>
              )}
            </section>

            <section className='Health_card'>
              <span className='Health_card_title'>{t('problem.medications', { count: problem.medications.length })}</span>
              {problem.medications.length ? (
                <ul className='Problem_List'>
                  {problem.medications.map((medication) => (
                    <li key={medication.id}>
                      <em>{medication.active ? t('problem.taking') : t('problem.stopped')}</em>
                      <span>{medication.name}</span>
                      {medication.startDate && (
                        <small>
                          {formatDate(medication.startDate)}
                          {medication.endDate && ` → ${formatDate(medication.endDate)}`}
                        </small>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='Health_card_description'>{t('problem.medicationsEmpty')}</p>
              )}
            </section>

            <section className='Health_card'>
              <span className='Health_card_title'>{t('problem.illnesses', { count: problem.illnesses.length })}</span>
              {problem.illnesses.length ? (
                <ul className='Problem_List'>
                  {problem.illnesses.map((illness) => (
                    <li key={illness.id}>
                      <em>{formatDate(illness.startDate)}</em>
                      <span>{illness.name}</span>
                      {illness.endDate && <small>{t('problem.until', { date: formatDate(illness.endDate) })}</small>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='Health_card_description'>{t('problem.illnessesEmpty')}</p>
              )}
            </section>
          </div>

          <section className='Health_card'>
            <div className='Health_card_head'>
              <div>
                <span className='Health_card_title'>{t('problem.exams', { count: problem.exams.length })}</span>
                <p className='Health_card_description'>{t('problem.examsDescription')}</p>
              </div>
            </div>
            {problem.exams.length ? (
              <div className='Diary_Day'>
                {problem.exams.map((exam) => (
                  <div key={exam.id} className='Diary_Entry Medical_Entry'>
                    <div className='Diary_Entry_Head'>
                      <em>{exam.date ? formatDate(exam.date) : t(`medical.exams.statuses.${exam.status}`)}</em>
                      <span className='Medical_Badge'>{t(`medical.examKinds.${exam.kind}`)}</span>
                      <span className='Diary_Kind'>{exam.title}</span>
                      {exam.bodyPart && <span>{exam.bodyPart}</span>}
                    </div>
                    {exam.summary && <p>{exam.summary}</p>}
                    <Health_Files owner='exam' ownerId={exam.id} files={exam.files} onChange={() => void fetchProblem()} />
                  </div>
                ))}
              </div>
            ) : (
              <p className='Health_card_description'>{t('problem.examsEmpty')}</p>
            )}
          </section>

          <section className='Health_card'>
            <div className='Health_card_head'>
              <div>
                <span className='Health_card_title'>{t('problem.documents', { count: problem.labs.length + problem.documents.length })}</span>
                <p className='Health_card_description'>{t('problem.documentsDescription')}</p>
              </div>
              <div className='Health_card_actions'>
                <button type='button' className='Health_see_all' onClick={() => navigate('/MyHomeLab/Health/Documents')}>
                  {t('problem.openDocuments')}
                </button>
              </div>
            </div>
            {problem.labs.length + problem.documents.length ? (
              <ul className='Problem_List'>
                {problem.labs.map((report) => (
                  <li key={report.id}>
                    <em>{formatDate(report.collectedAt)}</em>
                    <button type='button' className='Problem_Link' onClick={() => navigate(`/MyHomeLab/Health/Labs/${report.id}`)}>
                      {t('problem.labReport', { lab: report.lab ?? t('labs.title') })}
                    </button>
                    <small>{report.outOfRange ? t('labs.outCount', { count: report.outOfRange }) : t('history.allInRange')}</small>
                  </li>
                ))}
                {problem.documents.map((document) => (
                  <li key={document.id}>
                    <em>{formatDate(document.date)}</em>
                    <span>{`${t(`documents.kinds.${document.kind}`)} · ${document.title}`}</span>
                    {document.summary && <small>{document.summary}</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className='Health_card_description'>{t('problem.documentsEmpty')}</p>
            )}
          </section>

          <section className='Health_card'>
            <div className='Health_card_head'>
              <div>
                <span className='Health_card_title'>{t('problem.files')}</span>
                <p className='Health_card_description'>{t('problem.filesDescription')}</p>
              </div>
            </div>
            <Health_Files owner='condition' ownerId={problem.id} files={problem.files} onChange={() => void fetchProblem()} />
          </section>
        </>
      )}
    </div>
  );
};

export default Problem;
