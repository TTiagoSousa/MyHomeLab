import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Zigbee_Dongle_Account_Modal from '../../../Components/Modals/Zigbee_Dongle_Account_Modal/Zigbee_Dongle_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const Zigbee_Dongle_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('ZIGBEE_DONGLE');
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.zigbeeDongle.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.zigbeeDongle.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? 'ZB'}
            title={account.displayName ?? t('apps.zigbeeDongle.title')}
            meta={account.appHost ?? ''}
            chips={<span className='Apps_chip'>{t('apps.zigbeeDongle.kind')}</span>}
            onOpen={() => navigate(`/MyHomeLab/Apps/ZigbeeDongle/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.zigbeeDongle.connect')} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.zigbeeDongle.agentsNote')}</p>

      {connecting && (
        <Zigbee_Dongle_Account_Modal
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

export default Zigbee_Dongle_Accounts;
