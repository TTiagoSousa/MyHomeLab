import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import './Instance_Standby_Banner.scss';
import { useInstanceMode } from '../../Hooks/Instance/useInstanceMode';
import { useAuth } from '../../Contexts/Auth_Context';

const Instance_Standby_Banner = () => {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const { role } = useAuth();
  const { mode } = useInstanceMode();

  if (!mode?.standby) return null;

  return (
    <div className='Instance_Standby_Banner' role='status'>
      <span className='Instance_Standby_Banner_Dot' />
      <span className='Instance_Standby_Banner_Text'>
        <strong>{t('instance.banner.title')}</strong>
        <span>{t('instance.banner.text')}</span>
      </span>
      {role === 'ADMIN' && (
        <button type='button' onClick={() => navigate('/MyHomeLab/Admin')}>
          {t('instance.banner.open')}
        </button>
      )}
    </div>
  );
};

export default Instance_Standby_Banner;
