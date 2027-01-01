import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Google_Cloud_Account_Modal from '../../../Components/Modals/Google_Cloud_Account_Modal/Google_Cloud_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Google_Cloud_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('GOOGLE_CLOUD');
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.googleCloud.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.googleCloud.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? 'GC'}
            title={account.displayName ?? t('apps.googleCloud.title')}
            meta={account.username ?? ''}
            chips={<span className='Apps_chip'>{t('apps.googleCloud.kind')}</span>}
            onOpen={() => navigate(`/MyHomeLab/Apps/GoogleCloud/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.googleCloud.connect')} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.googleCloud.agentsNote')}</p>

      {connecting && (
        <Google_Cloud_Account_Modal
          onClose={() => setConnecting(false)}
          onSaved={() => {
            setConnecting(false);
            fetchConnectedAccounts();
          }}
        />
      )}
    </Apps_Page>
  );
};

export default Google_Cloud_Accounts;
