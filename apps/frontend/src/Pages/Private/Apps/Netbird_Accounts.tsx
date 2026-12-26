import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Netbird_Account_Modal from '../../../Components/Modals/Netbird_Account_Modal/Netbird_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Netbird_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('NETBIRD');
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.netbird.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.netbird.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? 'NB'}
            title={account.displayName ?? t('apps.netbird.title')}
            meta={account.appHost ?? ''}
            chips={<span className='Apps_chip'>{t('apps.netbird.kind')}</span>}
            onOpen={() => navigate(`/MyHomeLab/Apps/Netbird/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.netbird.connect')} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.netbird.agentsNote')}</p>

      {connecting && (
        <Netbird_Account_Modal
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

export default Netbird_Accounts;
