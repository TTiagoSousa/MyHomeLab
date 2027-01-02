import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Medical_Form_Card_Props {
  title: string;
  description?: string;
  error: string;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onCancel: () => void;
  children: ReactNode;
}

const Medical_Form_Card = ({ title, description, error, saving, canSave, onSave, onCancel, children }: Medical_Form_Card_Props) => {
  const { t } = useTranslation('health');
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <section ref={cardRef} className='Health_card Medical_Form'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{title}</span>
          {description && <p className='Health_card_description'>{description}</p>}
        </div>
      </div>

      {children}

      {error && <p className='Health_Form_Error'>{error}</p>}

      <div className='Diary_Actions'>
        <button type='button' className='Health_see_all' disabled={saving} onClick={onCancel}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className='Health_Form_Save' disabled={!canSave || saving} onClick={onSave}>
          {saving ? t('medical.saving') : t('medical.save')}
        </button>
      </div>
    </section>
  );
};

export default Medical_Form_Card;
