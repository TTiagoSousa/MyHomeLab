import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Server_Modal/Server_Modal.scss';
import './Instance_Activate_Modal.scss';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Instance_Activate_Modal_Props {
  standby: boolean;
  saving: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
}

const Instance_Activate_Modal = ({ standby, saving, error, onConfirm, onClose }: Instance_Activate_Modal_Props) => {
  const { t } = useTranslation('admin');
  const [confirmed, setConfirmed] = useState(false);
  const action = standby ? 'activate' : 'standby';

  return (
    <Modal_Shell overlayClassName='Server_Modal_Overlay' className='Server_Modal Instance_Activate_Modal' onClose={onClose} busy={saving} label={t(`instance.${action}.title`)}>
      <div className='Server_Modal_Head'>
        <span className='Server_Modal_Mark danger'>!</span>
        <div>
          <span className='Server_Modal_Title'>{t(`instance.${action}.title`)}</span>
          <span className='Server_Modal_Kind'>{t('instance.kicker')}</span>
        </div>
      </div>

      <div className='Instance_Activate_Body'>
        <p className='Instance_Activate_Warning'>{t(`instance.${action}.warning`)}</p>
        <ul className='Instance_Activate_List'>
          {(t('instance.jobs', { returnObjects: true }) as string[]).map((job) => (
            <li key={job}>{job}</li>
          ))}
        </ul>

        <label className='Server_Modal_Check'>
          <span>
            {t(`instance.${action}.check`)}
            <small>{t(`instance.${action}.checkHint`)}</small>
          </span>
          <input type='checkbox' checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        </label>

        {error && <p className='Server_Modal_Error' role='alert'>{error}</p>}
      </div>

      <div className='Server_Modal_Actions'>
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={saving}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className={`Save_Button${standby ? '' : ' danger'}`} onClick={onConfirm} disabled={!confirmed || saving}>
          {saving ? t('instance.saving') : t(`instance.${action}.submit`)}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Instance_Activate_Modal;
