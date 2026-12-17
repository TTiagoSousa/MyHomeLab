import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Settings_Reset.scss';
import Account_Reset_Modal from '../../../Components/Modals/Account_Reset_Modal/Account_Reset_Modal';

const Settings_Reset = () => {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);

  return (
    <div className='Settings_section Settings_danger'>
      <div className='Settings_section_title'>{t('reset.title')}</div>
      <p className='Settings_section_description'>{t('reset.description')}</p>
      <div className='Settings_danger_row'>
        <div className='Settings_danger_text'>
          <strong>{t('reset.action')}</strong>
          <span>{t('reset.actionHint')}</span>
        </div>
        <button type='button' className='Settings_danger_button' onClick={() => setOpen(true)}>
          {t('reset.open')}
        </button>
      </div>
      {open && <Account_Reset_Modal onClose={() => setOpen(false)} />}
    </div>
  );
};

export default Settings_Reset;
