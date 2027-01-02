import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Appointment, AppointmentPayload } from '../../../../Hooks/Health/medicalTypes';
import Medical_Appointment_Form from './Medical_Appointment_Form';
import Medical_Appointment_Item from './Medical_Appointment_Item';
import Medical_Section from './Medical_Section';
import Medical_Visit_Prep from './Medical_Visit_Prep';
import type { MedicalLinkSources } from './medicalLinks';
import { isScheduled } from './medicalFormat';

interface Medical_Appointments_Props {
  links: MedicalLinkSources;
  appointments: Appointment[];
  saving: boolean;
  onSave: (payload: AppointmentPayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
}

type Editing = { appointment: Appointment | null } | null;

const Medical_Appointments = ({ appointments, links, saving, onSave, onRemove }: Medical_Appointments_Props) => {
  const { t } = useTranslation('health');
  const [editing, setEditing] = useState<Editing>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const scheduled = appointments.filter((appointment) => isScheduled(appointment.at)).reverse();
  const past = appointments.filter((appointment) => !isScheduled(appointment.at));

  const group = (title: string, items: Appointment[], future: boolean) =>
    items.length > 0 && (
      <div className='Diary_Day'>
        <span className='Diary_Day_Label'>{title}</span>
        {items.map((appointment) => (
          <Medical_Appointment_Item
            key={appointment.id}
            appointment={appointment}
            future={future}
            onEdit={() => setEditing({ appointment })}
            onRemove={() => onRemove(appointment.id)}
            onPrepare={() => setPreparingId(appointment.id)}
          />
        ))}
      </div>
    );

  return (
    <>
      {preparingId && <Medical_Visit_Prep key={preparingId} appointmentId={preparingId} onClose={() => setPreparingId(null)} />}

      {editing && (
        <Medical_Appointment_Form
          key={editing.appointment?.id ?? 'new'}
          appointment={editing.appointment}
          links={links}
          saving={saving}
          onSave={onSave}
          onClose={() => setEditing(null)}
        />
      )}

      <Medical_Section
        title={t('medical.appointments.title')}
        description={t('medical.appointments.description')}
        actionLabel={t('medical.appointments.add')}
        onAction={() => setEditing({ appointment: null })}
      >
        {appointments.length ? (
          <div className='Diary_Days'>
            {group(t('medical.appointments.scheduled', { count: scheduled.length }), scheduled, true)}
            {group(t('medical.appointments.past', { count: past.length }), past, false)}
          </div>
        ) : (
          <div className='Health_empty'>{t('medical.appointments.empty')}</div>
        )}
      </Medical_Section>
    </>
  );
};

export default Medical_Appointments;
