import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Frigate_Account_Modal from '../../../Components/Modals/Frigate_Account_Modal/Frigate_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Frigate_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('FRIGATE');
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.frigate.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.frigate.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? 'FR'}
            title={account.displayName ?? t('apps.frigate.title')}
            meta={account.appHost ?? ''}
            chips={
              account.appLatestVersion ? <span className='Apps_chip update'>{t('apps.frigate.updateChip', { version: account.appLatestVersion })}</span> : undefined
            }
            onOpen={() => navigate(`/MyHomeLab/Apps/Frigate/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.frigate.connect')} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.frigate.agentsNote')}</p>

      {connecting && (
        <Frigate_Account_Modal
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

export default Frigate_Accounts;
