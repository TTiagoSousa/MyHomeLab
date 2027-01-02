import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import Health_Files from '../../../../Components/Health/Health_Files/Health_Files';
import type {
  Vaccine,
  VaccineDueSource,
  VaccinePayload,
  VaccineSite,
  VaccineStatus,
} from '../../../../Hooks/Health/medicalTypes';
import Medical_Form_Card from './Medical_Form_Card';
import Medical_Quick_Options from './Medical_Quick_Options';
import {
  COMMON_VACCINES,
  VACCINE_DUE_SOURCES,
  VACCINE_SITES,
  addMonths,
  isDay,
  textOrNull,
  todayInput,
} from './medicalFormat';

export interface VaccineDraft {
  vaccine: Vaccine | null;
  status: VaccineStatus;
  name?: string;
}

interface Medical_Vaccine_Form_Props {
  draft: VaccineDraft;
  names: string[];
  saving: boolean;
  onSave: (payload: VaccinePayload, id?: string) => Promise<string | null>;
  onFilesChange: () => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const STATUSES: VaccineStatus[] = ['TAKEN', 'PLANNED', 'SKIPPED'];

const Medical_Vaccine_Form = ({ draft, names, saving, onSave, onFilesChange, onRemove, onClose }: Medical_Vaccine_Form_Props) => {
  const { t } = useTranslation('health');
  const vaccine = draft.vaccine;
  const [status, setStatus] = useState<VaccineStatus>(draft.status);
  const [name, setName] = useState(vaccine?.name ?? draft.name ?? '');
  const [date, setDate] = useState(vaccine?.date ?? todayInput());
  const [dueDate, setDueDate] = useState(vaccine?.dueDate ?? '');
  const [dueSource, setDueSource] = useState<string>(vaccine?.dueSource ?? '');
  const [dose, setDose] = useState(vaccine?.dose ?? '');
  const [lot, setLot] = useState(vaccine?.lot ?? '');
  const [place, setPlace] = useState(vaccine?.place ?? '');
  const [administeredBy, setAdministeredBy] = useState(vaccine?.administeredBy ?? '');
  const [site, setSite] = useState<string>(vaccine?.site ?? '');
  const [reaction, setReaction] = useState(vaccine?.reaction ?? '');
  const [nextDueDate, setNextDueDate] = useState('');
  const [notes, setNotes] = useState(vaccine?.notes ?? '');
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const handleRemove = () => {
    if (!vaccine) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    onRemove(vaccine.id);
    onClose();
  };

  const planned = status === 'PLANNED';
  const canSave =
    name.trim().length > 0 &&
    (planned ? isDay(dueDate) : isDay(date)) &&
    (!dueDate || isDay(dueDate)) &&
    (!nextDueDate || isDay(nextDueDate));
  const baseDay = isDay(date) ? date : todayInput();
  const suggestions = [...new Set([...names, ...COMMON_VACCINES.map((option) => t(`medical.vaccines.common.${option}`))])];

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave(
      {
        name: name.trim(),
        status,
        date: planned ? null : date,
        dueDate: dueDate || null,
        dueSource: (dueSource || null) as VaccineDueSource | null,
        dose: textOrNull(dose),
        lot: planned ? null : textOrNull(lot),
        place: textOrNull(place),
        administeredBy: planned ? null : textOrNull(administeredBy),
        site: planned ? null : ((site || null) as VaccineSite | null),
        reaction: planned ? null : textOrNull(reaction),
        nextDueDate: status === 'TAKEN' ? nextDueDate || null : null,
        notes: textOrNull(notes),
      },
      vaccine?.id,
    );
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Medical_Form_Card
      title={vaccine ? t('medical.vaccines.editTitle') : t(`medical.vaccines.addTitles.${draft.status}`)}
      description={t('medical.vaccines.formDescription')}
      error={error}
      saving={saving}
      canSave={canSave}
      onSave={() => void handleSave()}
      onCancel={onClose}
    >
      <datalist id='medical-vaccine-names'>
        {suggestions.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>

      <div className='Diary_Kinds' role='radiogroup' aria-label={t('medical.vaccines.statusLabel')}>
        {STATUSES.map((option) => (
          <button
            key={option}
            type='button'
            role='radio'
            aria-checked={status === option}
            className={status === option ? 'active' : ''}
            onClick={() => setStatus(option)}
          >
            {t(`medical.vaccines.statuses.${option}`)}
          </button>
        ))}
      </div>

      <div className='Health_Form medical'>
        <div className='Health_Form_Field'>
          <label htmlFor='vaccine-name'>{t('medical.fields.vaccine')}</label>
          <Global_Input
            id='vaccine-name'
            value={name}
            maxLength={120}
            list='medical-vaccine-names'
            placeholder={t('medical.vaccines.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {!planned && (
          <div className='Health_Form_Field'>
            <label htmlFor='vaccine-date'>{t(status === 'SKIPPED' ? 'medical.vaccines.skippedOn' : 'medical.vaccines.takenOn')}</label>
            <Global_Input id='vaccine-date' type='date' value={date ?? ''} onChange={(e) => setDate(e.target.value)} />
          </div>
        )}
        <div className='Health_Form_Field'>
          <label htmlFor='vaccine-dose'>{t('medical.fields.dose')}</label>
          <Global_Input
            id='vaccine-dose'
            value={dose}
            maxLength={60}
            placeholder={t('medical.vaccines.dosePlaceholder')}
            onChange={(e) => setDose(e.target.value)}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='vaccine-due'>{t('medical.vaccines.dueDate')}</label>
          <Global_Input id='vaccine-due' type='date' value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='vaccine-due-source'>{t('medical.vaccines.dueSource')}</label>
          <Global_Dropdown
            id='vaccine-due-source'
            value={dueSource}
            onChange={setDueSource}
            options={[
              { value: '', label: t('medical.links.none') },
              ...VACCINE_DUE_SOURCES.map((option) => ({ value: option, label: t(`medical.vaccines.dueSources.${option}`) })),
            ]}
          />
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='vaccine-place'>{t('medical.fields.place')}</label>
          <Global_Input
            id='vaccine-place'
            value={place}
            maxLength={160}
            placeholder={t('medical.vaccines.placePlaceholder')}
            onChange={(e) => setPlace(e.target.value)}
          />
        </div>
        {!planned && (
          <>
            <div className='Health_Form_Field'>
              <label htmlFor='vaccine-lot'>{t('medical.vaccines.lot')}</label>
              <Global_Input id='vaccine-lot' value={lot} maxLength={60} onChange={(e) => setLot(e.target.value)} />
            </div>
            <div className='Health_Form_Field'>
              <label htmlFor='vaccine-by'>{t('medical.vaccines.administeredBy')}</label>
              <Global_Input
                id='vaccine-by'
                value={administeredBy}
                maxLength={120}
                onChange={(e) => setAdministeredBy(e.target.value)}
              />
            </div>
            <div className='Health_Form_Field'>
              <label htmlFor='vaccine-site'>{t('medical.vaccines.site')}</label>
              <Global_Dropdown
                id='vaccine-site'
                value={site}
                onChange={setSite}
                options={[
                  { value: '', label: t('medical.links.none') },
                  ...VACCINE_SITES.map((option) => ({ value: option, label: t(`medical.vaccines.sites.${option}`) })),
                ]}
              />
            </div>
          </>
        )}
      </div>

      {status === 'TAKEN' && (
        <>
          <div className='Health_Form_Field'>
            <label htmlFor='vaccine-reaction'>{t('medical.vaccines.reaction')}</label>
            <Global_Input
              id='vaccine-reaction'
              value={reaction}
              maxLength={1000}
              placeholder={t('medical.vaccines.reactionPlaceholder')}
              onChange={(e) => setReaction(e.target.value)}
            />
          </div>
          <div className='Medical_Date_Row'>
            <div className='Health_Form_Field'>
              <label htmlFor='vaccine-next'>{t('medical.vaccines.nextDue')}</label>
              <Global_Input id='vaccine-next' type='date' value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} />
            </div>
            <Medical_Quick_Options
              onPick={setNextDueDate}
              options={[
                { label: t('medical.quick.months', { count: 1 }), value: addMonths(baseDay, 1) },
                { label: t('medical.quick.months', { count: 6 }), value: addMonths(baseDay, 6) },
                { label: t('medical.quick.years', { count: 1 }), value: addMonths(baseDay, 12) },
                { label: t('medical.quick.years', { count: 10 }), value: addMonths(baseDay, 120) },
                { label: t('medical.quick.none'), value: '' },
              ]}
            />
          </div>
          <p className='Medical_Hint'>{t('medical.vaccines.nextDueHint')}</p>
        </>
      )}

      <div className='Health_Form_Field'>
        <label htmlFor='vaccine-notes'>{t('medical.fields.notes')}</label>
        <textarea
          id='vaccine-notes'
          className='Diary_Text'
          rows={2}
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {vaccine ? (
        <>
          <Health_Files owner='vaccine' ownerId={vaccine.id} files={vaccine.files} onChange={onFilesChange} />
          <button
            type='button'
            className={`Health_see_all danger Vaccine_Remove${confirmRemove ? ' confirm' : ''}`}
            onClick={handleRemove}
            onBlur={() => setConfirmRemove(false)}
          >
            {confirmRemove ? t('medical.confirmRemove') : t('medical.vaccines.removeDose')}
          </button>
        </>
      ) : (
        <p className='Medical_Hint'>{t('medical.vaccines.photoHint')}</p>
      )}
    </Medical_Form_Card>
  );
};

export default Medical_Vaccine_Form;
