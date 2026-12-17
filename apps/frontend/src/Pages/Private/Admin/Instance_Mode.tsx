import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInstanceMode } from '../../../Hooks/Instance/useInstanceMode';
import Instance_Activate_Modal from '../../../Components/Modals/Instance_Activate_Modal/Instance_Activate_Modal';
import { dateLocale } from '../../../i18n';
import * as Icon from '../../../Imports/icons';

const Instance_Mode = () => {
  const { t } = useTranslation('admin');
  const { mode, saving, error, changeMode } = useInstanceMode();
  const [confirming, setConfirming] = useState(false);

  if (!mode) return null;

  const confirm = async () => {
    if (await changeMode(!mode.standby)) setConfirming(false);
  };

  return (
    <section className={`Admin_Backup Admin_Instance${mode.standby ? ' standby' : ''}`}>
      <header>
        <div>
          <span className='Admin_Backup_Title'>
            <Icon.Server />
            {t('instance.title')}
            <span className='Admin_Instance_State'>{t(mode.standby ? 'instance.state.standby' : 'instance.state.active')}</span>
          </span>
          <p>
            {mode.standby
              ? mode.restoredAt
                ? t('instance.descriptionStandbyRestored', { date: new Date(mode.restoredAt).toLocaleString(dateLocale()) })
                : t('instance.descriptionStandby')
              : t('instance.descriptionActive')}
          </p>
        </div>
        <div className='Admin_Backup_Actions'>
          <button type='button' className={mode.standby ? '' : 'danger'} onClick={() => setConfirming(true)}>
            {t(mode.standby ? 'instance.activate.open' : 'instance.standby.open')}
          </button>
        </div>
      </header>

      {confirming && (
        <Instance_Activate_Modal
          standby={mode.standby}
          saving={saving}
          error={error}
          onConfirm={() => void confirm()}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  );
};

export default Instance_Mode;
