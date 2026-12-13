import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Pbs_Account_Modal from '../../../Components/Modals/Pbs_Account_Modal/Pbs_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Pbs_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('PBS');
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.pbs.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.pbs.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? 'PBS'}
            title={account.displayName ?? t('apps.pbs.title')}
            meta={account.appHost ?? ''}
            chips={account.appLatestVersion ? <span className='Apps_chip update'>{t('apps.pbs.updateChip', { version: account.appLatestVersion })}</span> : undefined}
            onOpen={() => navigate(`/MyHomeLab/Apps/PBS/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.pbs.connect')} onAdd={() => setConnecting(true)} />
      )}

      {connecting && (
        <Pbs_Account_Modal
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

export default Pbs_Accounts;
