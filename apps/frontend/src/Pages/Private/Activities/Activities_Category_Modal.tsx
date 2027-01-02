import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { ActivityCategory, ActivityCategoryPayload } from '../../../Hooks/Activities/activityTypes';
import Activities_Modal_Frame from './Activities_Modal_Frame';
import { CATEGORY_COLORS } from './activitiesFormat';

interface Activities_Category_Modal_Props {
  existing: ActivityCategory | null;
  saving: boolean;
  onSave: (payload: ActivityCategoryPayload) => Promise<string | null>;
  onClose: () => void;
}

const Activities_Category_Modal = ({ existing, saving, onSave, onClose }: Activities_Category_Modal_Props) => {
  const { t } = useTranslation('activities');
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? CATEGORY_COLORS[0]);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const failure = await onSave({ name: name.trim(), color });
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Activities_Modal_Frame
      title={existing ? t('category.editTitle') : t('category.addTitle')}
      subtitle={t('category.subtitle')}
      saving={saving}
      canSave={name.trim().length > 0}
      error={error}
      onSave={() => void handleSave()}
      onClose={onClose}
    >
      <div className='Activities_Modal_Field'>
        <label htmlFor='activity-category-name'>{t('category.name')}</label>
        <Global_Input
          id='activity-category-name'
          value={name}
          maxLength={60}
          placeholder={t('category.namePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className='Activities_Modal_Field'>
        <span className='Activities_Modal_Label'>{t('category.color')}</span>
        <div className='Activities_Colors' role='radiogroup' aria-label={t('category.color')}>
          {CATEGORY_COLORS.map((option) => (
            <button
              key={option}
              type='button'
              role='radio'
              aria-checked={color === option}
              aria-label={option}
              className={color === option ? 'active' : ''}
              style={{ background: option }}
              onClick={() => setColor(option)}
            />
          ))}
        </div>
      </div>
    </Activities_Modal_Frame>
  );
};

export default Activities_Category_Modal;
