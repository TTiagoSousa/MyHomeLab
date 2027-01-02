import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { Activity, ActivityCategory, ActivityMode, ActivityPayload } from '../../../Hooks/Activities/activityTypes';
import Activities_Modal_Frame from './Activities_Modal_Frame';

const MODES: ActivityMode[] = ['RANGE', 'DURATION'];

interface Activities_Activity_Modal_Props {
  existing: Activity | null;
  categories: ActivityCategory[];
  categoryId: string | null;
  saving: boolean;
  onSave: (payload: ActivityPayload) => Promise<string | null>;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const Activities_Activity_Modal = ({ existing, categories, categoryId, saving, onSave, onRemove, onClose }: Activities_Activity_Modal_Props) => {
  const { t } = useTranslation('activities');
  const [name, setName] = useState(existing?.name ?? '');
  const [category, setCategory] = useState(existing?.categoryId ?? categoryId ?? categories[0]?.id ?? '');
  const [mode, setMode] = useState<ActivityMode>(existing?.mode ?? 'RANGE');
  const [archived, setArchived] = useState(existing?.archived ?? false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const failure = await onSave({ name: name.trim(), categoryId: category, mode, archived });
    if (failure) setError(failure);
    else onClose();
  };

  const handleRemove = () => {
    if (!existing) return;
    if (!confirming) return setConfirming(true);
    onRemove(existing.id);
    onClose();
  };

  return (
    <Activities_Modal_Frame
      title={existing ? t('activity.editTitle', { name: existing.name }) : t('activity.addTitle')}
      subtitle={t('activity.subtitle')}
      saving={saving}
      canSave={name.trim().length > 0 && Boolean(category)}
      error={error}
      onSave={() => void handleSave()}
      onClose={onClose}
      danger={
        existing && (
          <button type='button' className={`Remove_Button${confirming ? ' confirm' : ''}`} onClick={handleRemove} disabled={saving}>
            {confirming ? t('activity.confirmRemove') : t('actions.remove')}
          </button>
        )
      }
    >
      <div className='Activities_Modal_Row'>
        <div className='Activities_Modal_Field'>
          <label htmlFor='activity-name'>{t('activity.name')}</label>
          <Global_Input
            id='activity-name'
            value={name}
            maxLength={80}
            placeholder={t('activity.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className='Activities_Modal_Field'>
          <label htmlFor='activity-category'>{t('activity.category')}</label>
          <Global_Dropdown
            id='activity-category'
            value={category}
            onChange={setCategory}
            options={categories.map((item) => ({ value: item.id, label: item.name }))}
          />
        </div>
      </div>

      <div className='Activities_Modal_Field'>
        <span className='Activities_Modal_Label'>{t('activity.mode')}</span>
        <div className='Activities_Modal_Options' role='radiogroup' aria-label={t('activity.mode')}>
          {MODES.map((option) => (
            <button
              key={option}
              type='button'
              role='radio'
              aria-checked={mode === option}
              className={mode === option ? 'active' : ''}
              onClick={() => setMode(option)}
            >
              <strong>{t(`modes.${option}.label`)}</strong>
              <small>{t(`modes.${option}.hint`)}</small>
            </button>
          ))}
        </div>
      </div>

      {existing && (
        <label className='Activities_Modal_Check'>
          <input type='checkbox' checked={archived} onChange={(event) => setArchived(event.target.checked)} />
          {t('activity.archived')}
        </label>
      )}
    </Activities_Modal_Frame>
  );
};

export default Activities_Activity_Modal;
