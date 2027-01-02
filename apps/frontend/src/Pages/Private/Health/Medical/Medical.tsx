import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import './Medical.scss';
import { useMedical, type MedicalKind } from '../../../../Hooks/Health/useMedical';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import Medical_Upcoming_Card from './Medical_Upcoming_Card';
import Medical_Appointments from './Medical_Appointments';
import Medical_Vaccines from './Medical_Vaccines';
import Medical_Exams from './Medical_Exams';
import Medical_Illnesses from './Medical_Illnesses';
import Medical_Vision from './Medical_Vision';
import Medical_Lenses from './Medical_Lenses';
import { MEDICAL_TABS, type MedicalTab } from './medicalFormat';
import { useHealthConditions } from '../../../../Hooks/Health/useHealthConditions';

const Medical = () => {
  const { t } = useTranslation('health');
  const { medical, loading, saving, error, fetchMedical, saveItem, saveExam, removeItem } = useMedical();
  const { conditions } = useHealthConditions();
  const [tab, setTab] = useState<MedicalTab>('appointments');
  const links = {
    conditions,
    illnesses: medical?.illnesses ?? [],
    appointments: medical?.appointments ?? [],
  };

  const save = (kind: MedicalKind) => (payload: object, id?: string) => saveItem(kind, payload, id);
  const remove = (kind: MedicalKind) => (id: string) => void removeItem(kind, id);

  return (
    <div className='Health_Dashboard'>
      <Health_Dashboard_Header title={t('medical.title')} />

      {error && <div className='Health_empty'>{error}</div>}

      {!loading && medical && (
        <>
          <Medical_Upcoming_Card upcoming={medical.upcoming} />

          <div className='Diary_Kinds'>
            {MEDICAL_TABS.map((option) => (
              <button key={option} type='button' className={option === tab ? 'active' : ''} onClick={() => setTab(option)}>
                {t(`medical.tabs.${option}`)}
              </button>
            ))}
          </div>

          {tab === 'appointments' && (
            <Medical_Appointments
              appointments={medical.appointments}
              links={links}
              saving={saving}
              onSave={save('appointments')}
              onRemove={remove('appointments')}
            />
          )}
          {tab === 'vaccines' && (
            <Medical_Vaccines
              vaccines={medical.vaccines}
              saving={saving}
              onFilesChange={() => void fetchMedical()}
              onSave={save('vaccines')}
              onRemove={remove('vaccines')}
            />
          )}
          {tab === 'exams' && (
            <Medical_Exams
              exams={medical.exams}
              links={links}
              saving={saving}
              onSave={saveExam}
              onRemove={remove('exams')}
              onFilesChange={() => void fetchMedical()}
            />
          )}
          {tab === 'illnesses' && (
            <Medical_Illnesses
              illnesses={medical.illnesses}
              links={links}
              saving={saving}
              onFilesChange={() => void fetchMedical()}
              onSave={save('illnesses')}
              onRemove={remove('illnesses')}
            />
          )}
          {tab === 'vision' && (
            <>
              <Medical_Vision vision={medical.vision} saving={saving} onSave={save('vision')} onRemove={remove('vision')} />
              <Medical_Lenses lenses={medical.lenses} saving={saving} onSave={save('lenses')} onRemove={remove('lenses')} />
            </>
          )}
        </>
      )}
    </div>
  );
};

export default Medical;
