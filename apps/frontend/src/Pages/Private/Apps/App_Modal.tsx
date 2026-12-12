import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import Modal_Shell from '../../../Components/Modals/Modal_Shell/Modal_Shell';

interface App_Modal_Props {
  onClose: () => void;
  children: ReactNode;
}

const App_Modal = ({ onClose, children }: App_Modal_Props) => {
  const { t } = useTranslation('addons');

  return (
    <Modal_Shell overlayClassName='Apps_modal_overlay' className='Apps_modal' onClose={onClose}>
      <button type='button' className='Apps_modal_close' onClick={onClose} aria-label={t('apps.appSettings.close')} title={t('apps.appSettings.close')}>
        <Icon.Close />
      </button>
      {children}
    </Modal_Shell>
  );
};

export default App_Modal;
