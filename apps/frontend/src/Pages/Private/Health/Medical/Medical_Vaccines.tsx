import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Vaccine, VaccinePayload } from '../../../../Hooks/Health/medicalTypes';
import { useHealthProfile } from '../../../../Hooks/Health/useHealthProfile';
import Medical_Item_Actions from './Medical_Item_Actions';
import Medical_Vaccine_Form, { type VaccineDraft } from './Medical_Vaccine_Form';
import { formatDate, relativeDays, todayInput } from './medicalFormat';
import { groupVaccines, printBooklet } from './vaccineBooklet';

interface Medical_Vaccines_Props {
  vaccines: Vaccine[];
  saving: boolean;
  onSave: (payload: VaccinePayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
  onFilesChange: () => void;
}

const payloadOf = (vaccine: Vaccine, changes: Partial<VaccinePayload>): VaccinePayload => ({
  name: vaccine.name,
  status: vaccine.status,
  date: vaccine.date,
  dueDate: vaccine.dueDate,
  dueSource: vaccine.dueSource,
  dose: vaccine.dose,
  lot: vaccine.lot,
  place: vaccine.place,
  administeredBy: vaccine.administeredBy,
  site: vaccine.site,
  reaction: vaccine.reaction,
  notes: vaccine.notes,
  nextDueDate: null,
  ...changes,
});

const Medical_Vaccines = ({ vaccines, saving, onSave, onRemove, onFilesChange }: Medical_Vaccines_Props) => {
  const { t } = useTranslation('health');
  const { profile } = useHealthProfile();
  const [editing, setEditing] = useState<VaccineDraft | null>(null);
  const today = todayInput();
  const planned = vaccines
    .filter((vaccine) => vaccine.status === 'PLANNED' && vaccine.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const overdue = planned.filter((vaccine) => vaccine.dueDate! < today);
  const next = planned.filter((vaccine) => vaccine.dueDate! >= today);
  const history = groupVaccines(vaccines.filter((vaccine) => vaccine.status !== 'PLANNED'));
  const names = groupVaccines(vaccines).map((group) => group.name);
  const current = editing?.vaccine ? (vaccines.find((vaccine) => vaccine.id === editing.vaccine!.id) ?? editing.vaccine) : null;

  const plannedRow = (vaccine: Vaccine) => (
    <div key={vaccine.id} className={`Diary_Entry Medical_Entry Vaccine_Planned${vaccine.dueDate! < today ? ' overdue' : ''}`}>
      <div className='Diary_Entry_Head'>
        <em>{formatDate(vaccine.dueDate!)}</em>
        <span className='Diary_Kind'>{vaccine.name}</span>
        {vaccine.dose && <span>{vaccine.dose}</span>}
        <span className='Medical_Relative'>{relativeDays(t, vaccine.dueDate!, today)}</span>
        <Medical_Item_Actions onEdit={() => setEditing({ vaccine, status: vaccine.status })} onRemove={() => onRemove(vaccine.id)}>
          <button type='button' className='Health_see_all primary' onClick={() => setEditing({ vaccine, status: 'TAKEN' })}>
            {t('medical.vaccines.took')}
          </button>
          <button
            type='button'
            className='Health_see_all'
            disabled={saving}
            onClick={() => void onSave(payloadOf(vaccine, { status: 'SKIPPED', date: today }), vaccine.id)}
          >
            {t('medical.vaccines.skip')}
          </button>
        </Medical_Item_Actions>
      </div>
      {vaccine.dueSource && (
        <p className='Medical_Detail'>
          <span>{t('medical.vaccines.dueSource')}</span>
          {t(`medical.vaccines.dueSources.${vaccine.dueSource}`)}
        </p>
      )}
    </div>
  );

  return (
    <>
      {editing && (
        <Medical_Vaccine_Form
          key={`${editing.vaccine?.id ?? 'new'}-${editing.status}`}
          draft={{ ...editing, vaccine: current }}
          names={names}
          saving={saving}
          onSave={onSave}
          onFilesChange={onFilesChange}
          onRemove={onRemove}
          onClose={() => setEditing(null)}
        />
      )}

      <section className='Health_card'>
        <div className='Health_card_head'>
          <div>
            <span className='Health_card_title'>{t('medical.vaccines.title')}</span>
            <p className='Health_card_description'>{t('medical.vaccines.description')}</p>
          </div>
          <div className='Health_card_actions'>
            <button type='button' className='Health_see_all' onClick={() => setEditing({ vaccine: null, status: 'TAKEN' })}>
              {t('medical.vaccines.addTaken')}
            </button>
            <button type='button' className='Health_see_all' onClick={() => setEditing({ vaccine: null, status: 'PLANNED' })}>
              {t('medical.vaccines.addPlanned')}
            </button>
            {vaccines.length > 0 && (
              <button
                type='button'
                className='Health_see_all'
                onClick={() => printBooklet(t, vaccines, profile?.fullName ?? null)}
              >
                {t('medical.vaccines.print.action')}
              </button>
            )}
          </div>
        </div>

        {!vaccines.length && <div className='Health_empty'>{t('medical.vaccines.empty')}</div>}

        {overdue.length > 0 && (
          <div className='Diary_Day'>
            <span className='Diary_Day_Label overdue'>{t('medical.vaccines.overdue', { count: overdue.length })}</span>
            {overdue.map(plannedRow)}
          </div>
        )}

        {next.length > 0 && (
          <div className='Diary_Day'>
            <span className='Diary_Day_Label'>{t('medical.vaccines.next', { count: next.length })}</span>
            {next.map(plannedRow)}
          </div>
        )}

        {history.length > 0 && (
          <div className='Diary_Day'>
            <span className='Diary_Day_Label'>{t('medical.vaccines.history')}</span>
            {history.map((group) => (
              <div key={group.name} className='Vaccine_Group'>
                <span className='Vaccine_Group_Name'>{group.name}</span>
                <div className='Vaccine_Doses'>
                  {group.doses.map((dose) => (
                    <button
                      key={dose.id}
                      type='button'
                      className={`Vaccine_Dose ${dose.status.toLowerCase()}`}
                      onClick={() => setEditing({ vaccine: dose, status: dose.status })}
                    >
                      <b>{dose.dose ?? t(`medical.vaccines.statuses.${dose.status}`)}</b>
                      <span>{dose.date ? formatDate(dose.date) : '—'}</span>
                      {dose.files.length > 0 && <small>{t('files.count', { count: dose.files.length })}</small>}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
};

export default Medical_Vaccines;
