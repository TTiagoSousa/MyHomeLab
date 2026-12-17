import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import '../Server_Modal/Server_Modal.scss';
import './Account_Reset_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Modal_Shell from '../Modal_Shell/Modal_Shell';
import { useAccountReset, type ResetSummary } from '../../../Hooks/Settings/useAccountReset';
import { useAuth } from '../../../Contexts/Auth_Context';

const CONFIRM_WORD = 'APAGAR';

const SUMMARY_KEYS: (keyof ResetSummary)[] = [
  'accounts',
  'servers',
  'mcpServers',
  'workflows',
  'schedules',
  'emailRules',
  'agents',
  'conversations',
  'projects',
  'tasks',
  'todos',
  'docs',
  'events',
  'health',
];

interface Account_Reset_Modal_Props {
  onClose: () => void;
}

const Account_Reset_Modal = ({ onClose }: Account_Reset_Modal_Props) => {
  const { t } = useTranslation('settings');
  const navigate = useNavigate();
  const { role } = useAuth();
  const { summary, loading, resetting, error, reset } = useAccountReset();
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');

  const shown = summary ? SUMMARY_KEYS.filter((key) => summary[key] > 0) : [];
  const canReset = !resetting && password.length > 0 && confirm.trim() === CONFIRM_WORD;

  return (
    <Modal_Shell overlayClassName='Server_Modal_Overlay' className='Server_Modal Account_Reset_Modal' onClose={onClose} busy={resetting} label={t('reset.modalTitle')}>
      <div className='Server_Modal_Head'>
        <span className='Server_Modal_Mark danger'>!</span>
        <div>
          <span className='Server_Modal_Title'>{t('reset.modalTitle')}</span>
          <span className='Server_Modal_Kind'>{t('reset.kicker')}</span>
        </div>
      </div>

      <div className='Account_Reset_Body'>
        <p className='Account_Reset_Warning'>{t('reset.warning')}</p>

        <div className='Account_Reset_Summary'>
          <span className='Account_Reset_Label'>{t('reset.willDelete')}</span>
          {loading && <span className='Server_Modal_Hint'>{t('reset.counting')}</span>}
          {summary && !shown.length && <span className='Server_Modal_Hint'>{t('reset.nothing')}</span>}
          {shown.length > 0 && (
            <ul>
              {shown.map((key) => (
                <li key={key}>
                  <strong>{summary![key].toLocaleString()}</strong>
                  <span>{t(`reset.items.${key}`, { count: summary![key] })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className='Server_Modal_Hint'>{t('reset.external')}</p>

        {role === 'ADMIN' && (
          <div className='Account_Reset_Backup'>
            <span>{t('reset.backupHint')}</span>
            <button type='button' className='Cancel_Button' onClick={() => navigate('/MyHomeLab/Admin')} disabled={resetting}>
              {t('reset.backup')}
            </button>
          </div>
        )}

        <div className='Server_Modal_Field'>
          <label htmlFor='account-reset-confirm'>{t('reset.confirm', { word: CONFIRM_WORD })}</label>
          <Global_Input id='account-reset-confirm' autoComplete='off' value={confirm} placeholder={CONFIRM_WORD} onChange={(e) => setConfirm(e.target.value)} />
        </div>

        <div className='Server_Modal_Field'>
          <label htmlFor='account-reset-password'>{t('reset.password')}</label>
          <Global_Input id='account-reset-password' type='password' autoComplete='current-password' value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        {error && <p className='Server_Modal_Error' role='alert'>{error}</p>}
      </div>

      <div className='Server_Modal_Actions'>
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={resetting}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className='Save_Button danger' onClick={() => void reset(confirm.trim(), password)} disabled={!canReset}>
          {resetting ? t('reset.resetting') : t('reset.submit')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Account_Reset_Modal;
