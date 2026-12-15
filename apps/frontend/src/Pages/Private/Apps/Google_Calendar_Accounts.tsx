import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useGoogleConnectResult } from '../../../Hooks/ConnectedAccount/useGoogleConnectResult';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Google_Calendar_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('GOOGLE_CALENDAR');
  const { connectGoogleCalendarAccount, deleteConnectedAccount, loading } = useConnectedAccount();
  const [confirming, setConfirming] = useState('');
  useGoogleConnectResult();

  const disconnect = async (id: string) => {
    if (confirming !== id) {
      setConfirming(id);
      return;
    }
    setConfirming('');
    if (await deleteConnectedAccount(id)) fetchConnectedAccounts();
  };

  return (
    <Apps_Page
      title={t('apps.googleCalendar.title')}
      onAdd={connectGoogleCalendarAccount}
      addLabel={t('apps.googleCalendar.connect')}
    >
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.emailAddress ?? 'GC'}
            title={account.emailAddress ?? t('apps.googleCalendar.title')}
            meta={t('apps.googleCalendar.meta')}
            chips={!account.isActive && <span className='Apps_chip off'>{t('google.reconnectChip')}</span>}
            actions={
              <>
                {!account.isActive && (
                  <button type='button' className='danger' onClick={connectGoogleCalendarAccount}>
                    {t('google.reconnect')}
                  </button>
                )}
                <button type='button' className={confirming === account.id ? 'danger' : ''} disabled={loading} onClick={() => void disconnect(account.id)}>
                  {confirming === account.id ? t('apps.googleCalendar.confirmDisconnect') : t('apps.googleCalendar.disconnect')}
                </button>
              </>
            }
            onOpen={() => navigate('/MyHomeLab/Calendar?sync=1')}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.googleCalendar.connect')} onAdd={connectGoogleCalendarAccount} />
      )}
    </Apps_Page>
  );
};

export default Google_Calendar_Accounts;
