import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { Appointment, AppointmentPayload, Specialty } from '../../../../Hooks/Health/medicalTypes';
import { browserTimeZone, dateInput, timeInput } from '../Shared/healthFormat';
import Medical_Form_Card from './Medical_Form_Card';
import Medical_Link_Field from './Medical_Link_Field';
import { conditionOptions, type MedicalLinkSources } from './medicalLinks';
import Medical_Quick_Options from './Medical_Quick_Options';
import { SPECIALTIES, addMonths, isDay, textOrNull } from './medicalFormat';

interface Medical_Appointment_Form_Props {
  appointment: Appointment | null;
  links: MedicalLinkSources;
  saving: boolean;
  onSave: (payload: AppointmentPayload, id?: string) => Promise<string | null>;
  onClose: () => void;
}

const Medical_Appointment_Form = ({ appointment, links, saving, onSave, onClose }: Medical_Appointment_Form_Props) => {
  const { t } = useTranslation('health');
  const start = appointment ? new Date(appointment.at) : new Date();
  const [date, setDate] = useState(dateInput(start));
  const [time, setTime] = useState(appointment ? timeInput(start) : '09:00');
  const [specialty, setSpecialty] = useState<Specialty>(appointment?.specialty ?? 'GENERAL');
  const [doctor, setDoctor] = useState(appointment?.doctor ?? '');
  const [place, setPlace] = useState(appointment?.place ?? '');
  const [reason, setReason] = useState(appointment?.reason ?? '');
  const [notes, setNotes] = useState(appointment?.notes ?? '');
  const [followUpDate, setFollowUpDate] = useState(appointment?.followUpDate ?? '');
  const [duration, setDuration] = useState(appointment?.durationMin != null ? String(appointment.durationMin) : '');
  const [conditionId, setConditionId] = useState(appointment?.conditionId ?? '');
  const [error, setError] = useState('');

  const at = new Date(`${date}T${time}`);
  const minutes = Number(duration);
  const validDuration = duration.trim() === '' || (Number.isInteger(minutes) && minutes >= 5 && minutes <= 720);
  const canSave = !Number.isNaN(at.getTime()) && (!followUpDate || isDay(followUpDate)) && validDuration;
  const baseDay = isDay(date) ? date : dateInput(new Date());

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      {
        at: at.toISOString(),
        timeZone: browserTimeZone(at),
        specialty,
        doctor: textOrNull(doctor),
        place: textOrNull(place),
        reason: textOrNull(reason),
        notes: textOrNull(notes),
        followUpDate: followUpDate || null,
        durationMin: duration.trim() === '' ? null : minutes,
        conditionId: conditionId || null,
      },
      appointment?.id,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={appointment ? t('medical.appointments.editTitle') : t('medical.appointments.addTitle')}
      description={t('medical.appointments.formDescription')}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-date'>{t('medical.fields.date')}</label>
          <Global_Input id='appointment-date' type='date' value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-time'>{t('medical.fields.time')}</label>
          <Global_Input id='appointment-time' type='time' value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-duration'>{t('medical.appointments.duration')}</label>
          <Global_Input
            id='appointment-duration'
            type='number'
            value={duration}
            placeholder='30'
            onChange={(e) => setDuration(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-specialty'>{t('medical.fields.specialty')}</label>
          <Global_Dropdown
            id='appointment-specialty'
            value={specialty}
            onChange={(value) => setSpecialty(value as Specialty)}
            maxVisibleOptions={9}
            options={SPECIALTIES.map((option) => ({ value: option, label: t(`medical.specialties.${option}`) }))}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-doctor'>{t('medical.fields.doctor')}</label>
          <Global_Input
            id='appointment-doctor'
            value={doctor}
            maxLength={120}
            placeholder={t('medical.appointments.doctorPlaceholder')}
            onChange={(e) => setDoctor(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-place'>{t('medical.fields.place')}</label>
          <Global_Input
            id='appointment-place'
            value={place}
            maxLength={160}
            placeholder={t('medical.appointments.placePlaceholder')}
            onChange={(e) => setPlace(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-reason'>{t('medical.fields.reason')}</label>
          <Global_Input
            id='appointment-reason'
            value={reason}
            maxLength={300}
            placeholder={t('medical.appointments.reasonPlaceholder')}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <Medical_Link_Field
          id='appointment-condition'
          label={t('medical.links.condition')}
          value={conditionId}
          options={conditionOptions(t, links)}
          onChange={setConditionId}
        />
      </div>

      <div className='Health_Form_Field'>
        <label htmlFor='appointment-notes'>{t('medical.fields.saidNotes')}</label>
        <textarea
          id='appointment-notes'
          className='Diary_Text'
          rows={3}
          maxLength={4000}
          value={notes}
          placeholder={t('medical.appointments.notesPlaceholder')}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className='Medical_Date_Row'>
        <div className='Health_Form_Field'>
          <label htmlFor='appointment-follow-up'>{t('medical.fields.followUp')}</label>
          <Global_Input
            id='appointment-follow-up'
            type='date'
            value={followUpDate}
            onChange={(e) => setFollowUpDate(e.target.value)}
          />
        </div>
        <Medical_Quick_Options
          onPick={setFollowUpDate}
          options={[
            { label: t('medical.quick.months', { count: 3 }), value: addMonths(baseDay, 3) },
            { label: t('medical.quick.months', { count: 6 }), value: addMonths(baseDay, 6) },
            { label: t('medical.quick.years', { count: 1 }), value: addMonths(baseDay, 12) },
            { label: t('medical.quick.none'), value: '' },
          ]}
        />
      </div>
      <p className='Medical_Hint'>{t('medical.appointments.followUpHint')}</p>
    </Medical_Form_Card>
  );
};

export default Medical_Appointment_Form;
