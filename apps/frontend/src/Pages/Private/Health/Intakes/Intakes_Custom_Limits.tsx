import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type {
  IntakeLimit,
  IntakeLimitPayload,
  IntakeLimitPeriod,
  IntakeLimitTarget,
  IntakesData,
} from '../../../../Hooks/Health/intakesTypes';
import { intakeName, parseDecimal } from './intakesFormat';
import { limitAmount, limitLabel } from './intakeLimitFormat';

const PERIODS: IntakeLimitPeriod[] = ['DAY', 'WEEK', 'MONTH'];

interface Intakes_Custom_Limits_Props {
  data: IntakesData;
  saving: boolean;
  onSave: (payload: IntakeLimitPayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
}

const Intakes_Custom_Limits = ({ data, saving, onSave, onRemove }: Intakes_Custom_Limits_Props) => {
  const { t } = useTranslation('health');
  const [editing, setEditing] = useState<IntakeLimit | 'new' | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [choice, setChoice] = useState('CAFFEINE');
  const [max, setMax] = useState('');
  const [period, setPeriod] = useState<IntakeLimitPeriod>('WEEK');
  const [error, setError] = useState('');
  const own = data.limits.filter((limit) => !limit.base);

  const options = [
    { value: 'CAFFEINE', label: t('intakes.limits.targets.CAFFEINE') },
    { value: 'ALCOHOL', label: t('intakes.limits.targets.ALCOHOL') },
    ...data.presets
      .filter((preset) => !data.settings.hiddenPresets.includes(preset.id))
      .map((preset) => ({ value: `PRESET:${preset.id}`, label: intakeName(t, preset.id, preset.name) })),
    ...data.items.map((item) => ({ value: `ITEM:${item.id}`, label: item.name })),
  ];

  const open = (limit: IntakeLimit | 'new') => {
    setEditing(limit);
    setError('');
    if (limit === 'new') {
      setChoice('CAFFEINE');
      setMax('');
      setPeriod('WEEK');
      return;
    }
    setChoice(limit.ref ? `${limit.target}:${limit.ref}` : limit.target);
    setMax(String(limit.max));
    setPeriod(limit.period);
  };

  const [targetPart, refPart] = choice.split(':');
  const target = targetPart as IntakeLimitTarget;
  const maxValue = parseDecimal(max);
  const canSave = !saving && maxValue != null && maxValue >= 0.5;

  const handleSave = async () => {
    if (!canSave || maxValue == null) return;
    const label = options.find((option) => option.value === choice)?.label ?? choice;
    const failure = await onSave({ target, ref: refPart ?? null, label, max: maxValue, period }, editing !== 'new' ? editing?.id : undefined);
    if (failure) setError(failure);
    else setEditing(null);
  };

  const handleRemove = (id: string) => {
    if (confirmId !== id) return setConfirmId(id);
    setConfirmId(null);
    onRemove(id);
  };

  return (
    <div className='Intakes_Custom_Limits'>
      {own.map((limit) => (
        <div key={limit.id} className='Intakes_Custom_Limit'>
          <span className='Intakes_Custom_Limit_Name'>
            <strong>{limitLabel(t, limit)}</strong>
            <small>{t(`intakes.limits.every.${limit.period}`, { value: limitAmount(t, limit.target, limit.max) })}</small>
          </span>
          <div className='Intakes_Custom_Limit_Actions'>
            <button type='button' className='Health_see_all' onClick={() => open(limit)}>
              {t('intakes.edit')}
            </button>
            <button type='button' className={`Health_see_all danger${confirmId === limit.id ? ' confirm' : ''}`} onClick={() => handleRemove(limit.id)}>
              {confirmId === limit.id ? t('intakes.confirmRemove') : t('intakes.remove')}
            </button>
          </div>
        </div>
      ))}

      {editing ? (
        <>
          <div className='Health_Form intakes-custom-limit'>
            <div className='Health_Form_Field'>
              <label htmlFor='intake-limit-target'>{t('intakes.limits.on')}</label>
              <Global_Dropdown id='intake-limit-target' value={choice} onChange={setChoice} options={options} searchable={options.length > 8} />
            </div>
            <div className='Health_Form_Field'>
              <label htmlFor='intake-limit-max'>{t('intakes.limits.max', { unit: t(`intakes.limits.units.${target}`) })}</label>
              <Global_Input id='intake-limit-max' type='number' min='0' value={max} onChange={(event) => setMax(event.target.value)} />
            </div>
            <div className='Health_Form_Field'>
              <label htmlFor='intake-limit-period'>{t('intakes.limits.per')}</label>
              <Global_Dropdown
                id='intake-limit-period'
                value={period}
                onChange={(next) => setPeriod(next as IntakeLimitPeriod)}
                options={PERIODS.map((option) => ({ value: option, label: t(`intakes.limits.periods.${option}`) }))}
              />
            </div>
            <button type='button' className='Health_Form_Save' disabled={!canSave} onClick={() => void handleSave()}>
              {saving ? t('intakes.saving') : t('intakes.save')}
            </button>
            <button type='button' className='Health_see_all' onClick={() => setEditing(null)}>
              {t('common:actions.cancel')}
            </button>
          </div>
          {error && <p className='Health_Form_Error'>{error}</p>}
        </>
      ) : (
        <button type='button' className='Health_see_all' onClick={() => open('new')}>
          {t('intakes.limits.add')}
        </button>
      )}
    </div>
  );
};

export default Intakes_Custom_Limits;
