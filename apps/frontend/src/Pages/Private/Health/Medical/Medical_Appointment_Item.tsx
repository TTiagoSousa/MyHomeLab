import { useTranslation } from 'react-i18next';
import type { Appointment } from '../../../../Hooks/Health/medicalTypes';
import { dateInput, timeInput } from '../Shared/healthFormat';
import Medical_Detail from './Medical_Detail';
import Medical_Item_Actions from './Medical_Item_Actions';
import { formatDate } from './medicalFormat';

interface Medical_Appointment_Item_Props {
  appointment: Appointment;
  future: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onPrepare: () => void;
}

const Medical_Appointment_Item = ({ appointment, future, onEdit, onRemove, onPrepare }: Medical_Appointment_Item_Props) => {
  const { t } = useTranslation('health');
  const at = new Date(appointment.at);

  return (
    <div className={`Diary_Entry Medical_Entry${future ? ' future' : ''}`}>
      <div className='Diary_Entry_Head'>
        <em>
          {formatDate(dateInput(at))} · {timeInput(at)}
        </em>
        <span className='Diary_Kind'>{t(`medical.specialties.${appointment.specialty}`)}</span>
        {appointment.doctor && <span>{appointment.doctor}</span>}
        <Medical_Item_Actions onEdit={onEdit} onRemove={onRemove}>
          {future && (
            <button type='button' className='Health_see_all' onClick={onPrepare}>
              {t('medical.prep.open')}
            </button>
          )}
        </Medical_Item_Actions>
      </div>
      <Medical_Detail label={t('medical.fields.place')} value={appointment.place} />
      <Medical_Detail label={t('medical.fields.reason')} value={appointment.reason} />
      <Medical_Detail label={t('medical.fields.saidNotes')} value={appointment.notes} />
      <Medical_Detail
        label={t('medical.fields.followUp')}
        value={appointment.followUpDate ? formatDate(appointment.followUpDate) : null}
      />
    </div>
  );
};

export default Medical_Appointment_Item;
