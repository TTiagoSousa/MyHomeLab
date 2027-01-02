import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Medical_Item_Actions_Props {
  onEdit: () => void;
  onRemove: () => void;
  children?: ReactNode;
}

const Medical_Item_Actions = ({ onEdit, onRemove, children }: Medical_Item_Actions_Props) => {
  const { t } = useTranslation('health');
  const [confirming, setConfirming] = useState(false);

  const handleRemove = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onRemove();
  };

  return (
    <span className='Diary_Entry_Actions'>
      {children}
      <button type='button' className='Health_see_all' onClick={onEdit}>
        {t('medical.edit')}
      </button>
      <button
        type='button'
        className={`Health_see_all danger${confirming ? ' confirm' : ''}`}
        onClick={handleRemove}
        onBlur={() => setConfirming(false)}
      >
        {confirming ? t('medical.confirmRemove') : t('medical.remove')}
      </button>
    </span>
  );
};

export default Medical_Item_Actions;
