import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Medication_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import type { HealthCondition, Medication, MedicationKind, MedicationPayload } from '../../../Hooks/Health/healthTypes';
import { DOSE_UNITS, MEDICATION_KINDS, weekdayNames } from '../../../Pages/Private/Health/Medication/medicationFormat';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Medication_Modal_Props {
  existing: Medication | null;
  conditions: HealthCondition[];
  saving: boolean;
  onSave: (payload: MedicationPayload) => Promise<string | null>;
  onClose: () => void;
}

const Medication_Modal = ({ existing, conditions, saving, onSave, onClose }: Medication_Modal_Props) => {
  const { t } = useTranslation('health');
  const [kind, setKind] = useState<MedicationKind>(existing?.kind ?? 'MEDICATION');
  const [name, setName] = useState(existing?.name ?? '');
  const [brand, setBrand] = useState(existing?.brand ?? '');
  const [substance, setSubstance] = useState(existing?.substance ?? '');
  const [doseAmount, setDoseAmount] = useState(existing?.doseAmount != null ? String(existing.doseAmount) : '');
  const [doseUnit, setDoseUnit] = useState(existing?.doseUnit ?? 'mg');
  const [times, setTimes] = useState<string[]>(existing?.times.length ? existing.times : ['08:00']);
  const [timesPerDay, setTimesPerDay] = useState(existing?.timesPerDay != null ? String(existing.timesPerDay) : '');
  const [startDate, setStartDate] = useState(existing?.startDate ?? '');
  const [endDate, setEndDate] = useState(existing?.endDate ?? '');
  const [stillTaking, setStillTaking] = useState(!existing?.endDate);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [conditionId, setConditionId] = useState(existing?.condition?.id ?? '');
  const [asNeeded, setAsNeeded] = useState(existing?.asNeeded ?? false);
  const [maxPerDay, setMaxPerDay] = useState(existing?.maxPerDay != null ? String(existing.maxPerDay) : '');
  const [weekdays, setWeekdays] = useState<number[]>(existing?.weekdays ?? []);
  const [everyDays, setEveryDays] = useState(String(existing?.everyDays ?? 1));
  const [reminders, setReminders] = useState(existing?.reminders ?? true);
  const [stockUnits, setStockUnits] = useState(existing?.stockUnits != null ? String(existing.stockUnits) : '');
  const [unitsPerDose, setUnitsPerDose] = useState(String(existing?.unitsPerDose ?? 1));
  const [stockAlertDays, setStockAlertDays] = useState(String(existing?.stockAlertDays ?? 5));
  const [error, setError] = useState('');

  const numberOf = (value: string) => Number(value.replace(',', '.'));
  const validMax = maxPerDay.trim() === '' || (Number.isInteger(numberOf(maxPerDay)) && numberOf(maxPerDay) >= 1 && numberOf(maxPerDay) <= 24);
  const validEvery = Number.isInteger(numberOf(everyDays)) && numberOf(everyDays) >= 1 && numberOf(everyDays) <= 60;
  const validStock = stockUnits.trim() === '' || numberOf(stockUnits) >= 0;
  const validPerDose = numberOf(unitsPerDose) > 0;
  const validAlert = Number.isInteger(numberOf(stockAlertDays)) && numberOf(stockAlertDays) >= 0 && numberOf(stockAlertDays) <= 60;
  const validExtras = validMax && validEvery && validStock && validPerDose && validAlert;
  const toggleWeekday = (day: number) =>
    setWeekdays(weekdays.includes(day) ? weekdays.filter((value) => value !== day) : [...weekdays, day].sort());

  const amount = Number(doseAmount.replace(',', '.'));
  const perDay = Number(timesPerDay);
  const validAmount = doseAmount.trim() === '' || (Number.isFinite(amount) && amount >= 0);
  const validPerDay = times.length > 0 || timesPerDay.trim() === '' || (Number.isInteger(perDay) && perDay >= 1 && perDay <= 24);
  const validEnd = stillTaking || endDate !== '';
  const canSave =
    !saving &&
    name.trim().length > 0 &&
    validAmount &&
    validPerDay &&
    validEnd &&
    validExtras &&
    (asNeeded || times.every((time) => /^\d{2}:\d{2}$/.test(time)));

  const handleSave = async () => {
    if (!canSave) return;
    const failure = await onSave({
      kind,
      name: name.trim(),
      brand: brand.trim() || null,
      substance: substance.trim() || null,
      doseAmount: doseAmount.trim() === '' ? null : amount,
      doseUnit,
      times: asNeeded ? [] : times,
      timesPerDay: asNeeded ? null : times.length ? times.length : timesPerDay.trim() === '' ? null : perDay,
      startDate: startDate || null,
      endDate: stillTaking ? null : endDate || null,
      notes: notes.trim() || null,
      conditionId: conditionId || null,
      asNeeded,
      maxPerDay: asNeeded && maxPerDay.trim() !== '' ? numberOf(maxPerDay) : null,
      weekdays: asNeeded ? [] : weekdays,
      everyDays: asNeeded ? 1 : numberOf(everyDays),
      reminders,
      stockUnits: stockUnits.trim() === '' ? null : numberOf(stockUnits),
      unitsPerDose: numberOf(unitsPerDose),
      stockAlertDays: numberOf(stockAlertDays),
    });
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Modal_Shell overlayClassName='Medication_Modal_Overlay' className='Medication_Modal' onClose={onClose} busy={saving}>
      <div className='Medication_Modal_Head'>
        <span className='Medication_Modal_Title'>{existing ? t('medication.modal.editTitle') : t('medication.modal.title')}</span>
        <span className='Medication_Modal_Subtitle'>{t('medicationStatus.modal.subtitle')}</span>
      </div>

      <div className='Medication_Modal_Kinds' role='radiogroup' aria-label={t('medication.modal.kind')}>
        {MEDICATION_KINDS.map((option) => (
          <button
            key={option}
            type='button'
            role='radio'
            aria-checked={kind === option}
            className={kind === option ? 'active' : ''}
            onClick={() => setKind(option)}
          >
            {t(`medication.kinds.${option}`)}
          </button>
        ))}
      </div>

      <div className='Medication_Modal_Field'>
        <label htmlFor='medication-name'>{t('medication.modal.name')}</label>
        <Global_Input
          id='medication-name'
          value={name}
          placeholder={t(`medication.modal.namePlaceholder.${kind}`)}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className='Medication_Modal_Row'>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-substance'>{t('medication.modal.substance')}</label>
          <Global_Input
            id='medication-substance'
            value={substance}
            placeholder={t(`medication.modal.substancePlaceholder.${kind}`)}
            onChange={(e) => setSubstance(e.target.value)}
          />
        </div>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-brand'>{t('medication.modal.brand')}</label>
          <Global_Input
            id='medication-brand'
            value={brand}
            placeholder={t('medication.modal.brandPlaceholder')}
            onChange={(e) => setBrand(e.target.value)}
          />
        </div>
      </div>

      <div className='Medication_Modal_Field'>
        <label htmlFor='medication-condition'>{t('medication.modal.condition')}</label>
        <Global_Dropdown
          id='medication-condition'
          value={conditionId}
          onChange={setConditionId}
          maxVisibleOptions={8}
          options={[
            { value: '', label: t('medication.modal.noCondition') },
            ...conditions.map((condition) => ({
              value: condition.id,
              label: `${condition.name} · ${t(`conditions.kinds.${condition.kind}`)}`,
            })),
          ]}
        />
        <small className='Medication_Modal_Hint'>
          {conditions.length ? t('medication.modal.conditionHint') : t('medication.modal.noConditionsHint')}
        </small>
      </div>

      <div className='Medication_Modal_Row'>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-dose'>{t('medication.modal.dose')}</label>
          <Global_Input id='medication-dose' value={doseAmount} placeholder='1' onChange={(e) => setDoseAmount(e.target.value)} />
        </div>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-unit'>{t('medication.modal.unit')}</label>
          <Global_Dropdown
            id='medication-unit'
            value={doseUnit}
            onChange={setDoseUnit}
            maxVisibleOptions={8}
            options={DOSE_UNITS.map((unit) => ({ value: unit, label: t(`medication.units.${unit}`) }))}
          />
        </div>
      </div>

      <div className='Medication_Modal_Status' role='radiogroup' aria-label={t('doses.modal.mode')}>
        <button type='button' role='radio' aria-checked={!asNeeded} className={asNeeded ? '' : 'active'} onClick={() => setAsNeeded(false)}>
          {t('doses.modal.scheduled')}
        </button>
        <button type='button' role='radio' aria-checked={asNeeded} className={asNeeded ? 'active' : ''} onClick={() => setAsNeeded(true)}>
          {t('doses.modal.asNeeded')}
        </button>
      </div>

      {asNeeded && (
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-max'>{t('doses.modal.maxPerDay')}</label>
          <Global_Input id='medication-max' type='number' value={maxPerDay} placeholder='3' onChange={(e) => setMaxPerDay(e.target.value)} />
          <small className='Medication_Modal_Hint'>{t('doses.modal.maxPerDayHint')}</small>
        </div>
      )}

      {!asNeeded && (
      <div className='Medication_Modal_Times'>
        <div className='Medication_Modal_Section'>
          <span>{t('medication.modal.times')}</span>
          <small>{t('medication.modal.timesHint')}</small>
        </div>
        <div className='Medication_Modal_Time_List'>
          {times.map((time, index) => (
            <div key={index} className='Medication_Modal_Time'>
              <Global_Input
                type='time'
                value={time}
                onChange={(e) => setTimes(times.map((value, position) => (position === index ? e.target.value : value)))}
              />
              <button
                type='button'
                aria-label={t('medication.modal.removeTime')}
                title={t('medication.modal.removeTime')}
                onClick={() => setTimes(times.filter((_, position) => position !== index))}
              >
                ×
              </button>
            </div>
          ))}
          <button type='button' className='Medication_Modal_Add' onClick={() => setTimes([...times, '20:00'])}>
            {t('medication.modal.addTime')}
          </button>
        </div>
        {!times.length && (
          <div className='Medication_Modal_Field'>
            <label htmlFor='medication-per-day'>{t('medication.modal.timesPerDay')}</label>
            <Global_Input id='medication-per-day' type='number' value={timesPerDay} placeholder='1' onChange={(e) => setTimesPerDay(e.target.value)} />
          </div>
        )}
        <div className='Medication_Modal_Section'>
          <span>{t('doses.modal.weekdays')}</span>
          <small>{t('doses.modal.weekdaysHint')}</small>
        </div>
        <div className='Medication_Modal_Weekdays'>
          {weekdayNames().map((label, day) => (
            <button
              key={day}
              type='button'
              aria-pressed={weekdays.includes(day)}
              className={weekdays.includes(day) ? 'active' : ''}
              onClick={() => toggleWeekday(day)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-every'>{t('doses.modal.everyDays')}</label>
          <Global_Input id='medication-every' type='number' value={everyDays} placeholder='1' onChange={(e) => setEveryDays(e.target.value)} />
          <small className='Medication_Modal_Hint'>{t('doses.modal.everyDaysHint')}</small>
        </div>
        <label className='Medication_Modal_Check'>
          <input type='checkbox' checked={reminders} onChange={(e) => setReminders(e.target.checked)} />
          <span>{t('doses.modal.reminders')}</span>
        </label>
      </div>
      )}

      <div className='Medication_Modal_Times'>
        <div className='Medication_Modal_Section'>
          <span>{t('doses.modal.stock')}</span>
          <small>{t('doses.modal.stockHint')}</small>
        </div>
        <div className='Medication_Modal_Row three'>
          <div className='Medication_Modal_Field'>
            <label htmlFor='medication-stock'>{t('doses.modal.stockUnits')}</label>
            <Global_Input id='medication-stock' type='number' value={stockUnits} placeholder='30' onChange={(e) => setStockUnits(e.target.value)} />
          </div>
          <div className='Medication_Modal_Field'>
            <label htmlFor='medication-per-dose'>{t('doses.modal.unitsPerDose')}</label>
            <Global_Input id='medication-per-dose' type='number' value={unitsPerDose} placeholder='1' onChange={(e) => setUnitsPerDose(e.target.value)} />
          </div>
          <div className='Medication_Modal_Field'>
            <label htmlFor='medication-alert'>{t('doses.modal.stockAlertDays')}</label>
            <Global_Input id='medication-alert' type='number' value={stockAlertDays} placeholder='5' onChange={(e) => setStockAlertDays(e.target.value)} />
          </div>
        </div>
      </div>

      <div className='Medication_Modal_Status' role='radiogroup' aria-label={t('medicationStatus.modal.status')}>
        <button
          type='button'
          role='radio'
          aria-checked={stillTaking}
          className={stillTaking ? 'active' : ''}
          onClick={() => setStillTaking(true)}
        >
          {t('medicationStatus.modal.stillTaking')}
        </button>
        <button
          type='button'
          role='radio'
          aria-checked={!stillTaking}
          className={stillTaking ? '' : 'active'}
          onClick={() => setStillTaking(false)}
        >
          {t('medicationStatus.modal.stoppedTaking')}
        </button>
      </div>

      <div className='Medication_Modal_Row'>
        <div className='Medication_Modal_Field'>
          <label htmlFor='medication-start'>{t('medicationStatus.modal.startedOn')}</label>
          <Global_Input id='medication-start' type='date' value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        {!stillTaking && (
          <div className='Medication_Modal_Field'>
            <label htmlFor='medication-end'>{t('medicationStatus.modal.stoppedOn')}</label>
            <Global_Input id='medication-end' type='date' value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        )}
      </div>

      <div className='Medication_Modal_Field'>
        <label htmlFor='medication-notes'>{t('medication.modal.notes')}</label>
        <textarea
          id='medication-notes'
          rows={2}
          maxLength={1000}
          value={notes}
          placeholder={t('medication.modal.notesPlaceholder')}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {error && <p className='Medication_Modal_Error'>{error}</p>}

      <div className='Medication_Modal_Actions'>
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={saving}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className='Save_Button' onClick={() => void handleSave()} disabled={!canSave}>
          {saving ? t('medication.modal.saving') : t('medication.modal.save')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Medication_Modal;
