import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RunFrequency } from '@myhomelab/shared';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import { FREQUENCY_OPTIONS } from '../../../Constants/runFrequency';
import { useRenpho } from '../../../Hooks/Health/useRenpho';
import { dateLocale } from '../../../i18n';

interface Health_Import_Renpho_Props {
  onSynced: () => void;
  onClose: () => void;
}

const whenLabel = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const Health_Import_Renpho = ({ onSynced, onClose }: Health_Import_Renpho_Props) => {
  const { t } = useTranslation('health');
  const { connection, loading, busy, result, connect, updateSettings, syncNow, disconnect } = useRenpho();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [removeEntries, setRemoveEntries] = useState(false);

  if (loading) {
    return (
      <div className='Health_Import_Modal_Body'>
        <span className='Health_Import_Modal_Info'>{t('loading')}</span>
      </div>
    );
  }

  const closeButton = (
    <button type='button' className='Health_Import_Modal_Close' onClick={onClose} disabled={busy}>
      {t('import.close')}
    </button>
  );

  if (!connection?.connected) {
    const canConnect = !busy && email.trim().includes('@') && password.length > 0;
    const handleConnect = async () => {
      if (!canConnect) return;
      setError('');
      const failure = await connect(email.trim(), password);
      if (failure) setError(failure);
      else {
        setPassword('');
        onSynced();
      }
    };

    return (
      <>
        <div className='Health_Import_Modal_Body'>
          <span className='Health_Import_Modal_Text'>{t('import.renpho.help')}</span>
          <div className='Health_Import_OpenGym_Fields'>
            <div className='Health_Import_OpenGym_Field'>
              <label htmlFor='renpho-email'>{t('import.renpho.email')}</label>
              <Global_Input id='renpho-email' type='email' value={email} autoComplete='off' onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className='Health_Import_OpenGym_Field'>
              <label htmlFor='renpho-password'>{t('import.renpho.password')}</label>
              <Global_Input
                id='renpho-password'
                type='password'
                value={password}
                autoComplete='new-password'
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleConnect();
                }}
              />
            </div>
          </div>
          <span className='Health_Import_Modal_Info'>{t('import.renpho.sessionWarning')}</span>
          {busy && <span className='Health_Import_Modal_Info'>{t('import.renpho.connecting')}</span>}
          {error && <span className='Health_Import_Modal_Info error'>{error}</span>}
        </div>

        <div className='Health_Import_Modal_Footer'>
          {closeButton}
          <button type='button' className='Health_Import_Modal_Submit' disabled={!canConnect} onClick={() => void handleConnect()}>
            {busy ? t('import.renpho.connecting') : t('import.renpho.connect')}
          </button>
        </div>
      </>
    );
  }

  const handleSync = async () => {
    if (await syncNow()) onSynced();
  };

  const handleDisconnect = async () => {
    if (!confirmDisconnect) {
      setConfirmDisconnect(true);
      return;
    }
    await disconnect(removeEntries);
    setConfirmDisconnect(false);
    if (removeEntries) onSynced();
  };

  return (
    <>
      <div className='Health_Import_Modal_Body'>
        <div className='Health_Import_OpenGym_Connection'>
          <div className='Health_Import_OpenGym_Connection_main'>
            <span className='Health_Import_OpenGym_Connection_url'>{connection.accountName || connection.email}</span>
            <span className='Health_Import_OpenGym_Connection_meta'>
              {t('import.renpho.entries', { count: connection.entries ?? 0 })}
              {connection.lastSuccessAt ? ` · ${t('import.openGym.lastSync', { when: whenLabel(connection.lastSuccessAt) })}` : ''}
            </span>
          </div>
        </div>

        {result && (
          <span className='Health_Import_Modal_Info success'>
            {t(result.created ? 'import.renpho.result' : 'import.renpho.unchanged', { created: result.created, total: result.total })}
          </span>
        )}
        {connection.lastError && <span className='Health_Import_Modal_Info error'>{connection.lastError}</span>}

        <div className='Health_Import_OpenGym_Settings'>
          <label className='Health_Import_OpenGym_Toggle'>
            <input type='checkbox' checked={connection.isActive ?? true} onChange={(e) => void updateSettings({ isActive: e.target.checked })} />
            {t('import.openGym.auto')}
          </label>
          <div className='Health_Import_OpenGym_Field'>
            <label htmlFor='renpho-frequency'>{t('import.openGym.frequency')}</label>
            <Global_Dropdown
              id='renpho-frequency'
              value={connection.runFrequency ?? 'EVERY_6_HOURS'}
              searchable={false}
              disabled={connection.isActive === false}
              options={FREQUENCY_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
              onChange={(value) => void updateSettings({ runFrequency: value as RunFrequency })}
            />
          </div>
        </div>

        <span className='Health_Import_Modal_Text'>{t('import.renpho.matchHint')}</span>

        {confirmDisconnect && (
          <label className='Health_Import_OpenGym_Toggle'>
            <input type='checkbox' checked={removeEntries} onChange={(e) => setRemoveEntries(e.target.checked)} />
            {t('import.renpho.removeEntries', { count: connection.entries ?? 0 })}
          </label>
        )}
      </div>

      <div className='Health_Import_Modal_Footer'>
        <button
          type='button'
          className={`Health_Import_Modal_Close Health_Import_Modal_Footer_left${confirmDisconnect ? ' danger' : ''}`}
          disabled={busy}
          onClick={() => void handleDisconnect()}
        >
          {confirmDisconnect ? t('import.renpho.confirmDisconnect') : t('import.renpho.disconnect')}
        </button>
        {confirmDisconnect ? (
          <button type='button' className='Health_Import_Modal_Close' disabled={busy} onClick={() => setConfirmDisconnect(false)}>
            {t('import.cancel')}
          </button>
        ) : (
          closeButton
        )}
        <button type='button' className='Health_Import_Modal_Submit' disabled={busy} onClick={() => void handleSync()}>
          {busy ? t('import.openGym.syncing') : t('import.openGym.syncNow')}
        </button>
      </div>
    </>
  );
};

export default Health_Import_Renpho;
