import './Apps.scss';
import './Google_Drive.scss';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import { useGoogleConnectResult } from '../../../Hooks/ConnectedAccount/useGoogleConnectResult';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';
import Google_Drive_Links from './Google_Drive_Links';

const Google_Drive_Accounts = () => {
  const { t } = useTranslation('addons');
  const { connectedAccounts } = useConnectedAccounts('GOOGLE_DRIVE');
  const { connectGoogleDriveAccount } = useConnectedAccount();
  const navigate = useNavigate();
  useGoogleConnectResult();

  return (
    <Apps_Page title={t('apps.googleDrive.title')} onAdd={connectGoogleDriveAccount} addLabel={t('apps.googleDrive.connect')}>
      {connectedAccounts.length ? (
        <>
          {connectedAccounts.map((account) => (
            <Apps_Account_Card
              key={account.id}
              avatar={account.emailAddress ?? 'GD'}
              title={account.emailAddress ?? t('apps.googleDrive.title')}
              meta={t('apps.googleDrive.meta')}
              chips={!account.isActive && <span className='Apps_chip off'>{t('google.reconnectChip')}</span>}
              actions={
                !account.isActive && (
                  <button type='button' className='danger' onClick={connectGoogleDriveAccount}>
                    {t('google.reconnect')}
                  </button>
                )
              }
              onOpen={() => navigate(`/MyHomeLab/Apps/GoogleDrive/${account.id}`)}
            />
          ))}
          <Google_Drive_Links accounts={connectedAccounts} />
        </>
      ) : (
        <Apps_Empty_Card label={t('apps.googleDrive.connect')} onAdd={connectGoogleDriveAccount} />
      )}
    </Apps_Page>
  );
};

export default Google_Drive_Accounts;
