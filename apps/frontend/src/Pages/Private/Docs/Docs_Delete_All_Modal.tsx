import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../Components/Modals/Server_Modal/Server_Modal.scss';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Modal_Shell from '../../../Components/Modals/Modal_Shell/Modal_Shell';

interface Docs_Delete_All_Modal_Props {
  docs: number;
  sections: number;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const Docs_Delete_All_Modal = ({ docs, sections, busy, onConfirm, onClose }: Docs_Delete_All_Modal_Props) => {
  const { t } = useTranslation('docs');
  const [typed, setTyped] = useState('');
  const word = t('deleteAll.word');
  const confirmed = typed.trim().toUpperCase() === word.toUpperCase();

  return (
    <Modal_Shell overlayClassName='Server_Modal_Overlay' className='Server_Modal' onClose={onClose} busy={busy}>
      <div className='Server_Modal_Head'>
        <span className='Server_Modal_Mark'>D</span>
        <div>
          <span className='Server_Modal_Title'>{t('deleteAll.title')}</span>
          <span className='Server_Modal_Kind'>{t('deleteAll.kind')}</span>
        </div>
      </div>
      <p className='Server_Modal_Text'>{t('deleteAll.text', { docs, sections })}</p>
      <div className='Server_Modal_Field'>
        <label htmlFor='docs-delete-all'>{t('deleteAll.label', { word })}</label>
        <Global_Input id='docs-delete-all' autoComplete='off' value={typed} placeholder={word} onChange={(e) => setTyped(e.target.value)} />
      </div>
      <div className='Server_Modal_Actions'>
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={busy}>
          {t('deleteAll.cancel')}
        </button>
        <button type='button' className='Save_Button danger' onClick={onConfirm} disabled={!confirmed || busy}>
          {busy ? t('deleteAll.busy') : t('deleteAll.confirm')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Docs_Delete_All_Modal;
