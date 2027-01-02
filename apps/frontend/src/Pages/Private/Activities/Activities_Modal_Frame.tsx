import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Modal_Shell from '../../../Components/Modals/Modal_Shell/Modal_Shell';

interface Activities_Modal_Frame_Props {
  title: string;
  subtitle?: string;
  saving: boolean;
  canSave: boolean;
  error: string;
  onSave: () => void;
  onClose: () => void;
  danger?: ReactNode;
  children: ReactNode;
}

const Activities_Modal_Frame = ({ title, subtitle, saving, canSave, error, onSave, onClose, danger, children }: Activities_Modal_Frame_Props) => {
  const { t } = useTranslation('activities');

  return (
    <Modal_Shell overlayClassName='Activities_Modal_Overlay' className='Activities_Modal' onClose={onClose} busy={saving} label={title}>
      <div className='Activities_Modal_Head'>
        <span className='Activities_Modal_Title'>{title}</span>
        {subtitle && <span className='Activities_Modal_Subtitle'>{subtitle}</span>}
      </div>

      {children}

      {error && <p className='Activities_Modal_Error'>{error}</p>}

      <div className='Activities_Modal_Actions'>
        {danger}
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={saving}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className='Save_Button' onClick={onSave} disabled={!canSave || saving}>
          {saving ? t('actions.saving') : t('actions.save')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Activities_Modal_Frame;
