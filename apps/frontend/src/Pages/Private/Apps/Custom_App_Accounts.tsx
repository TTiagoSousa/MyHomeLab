import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useServiceMonitors } from '../../../Hooks/ServiceMonitors/useServiceMonitors';
import Custom_App_Account_Modal from '../../../Components/Modals/Custom_App_Account_Modal/Custom_App_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';

const MONITOR_CHIP = { UP: 'on', DOWN: 'off', UNKNOWN: '' } as const;

const Custom_App_Accounts = () => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts('CUSTOM_APP');
  const { monitors, fetchMonitors } = useServiceMonitors();
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={t('apps.customApp.title')} onAdd={() => setConnecting(true)} addLabel={t('apps.customApp.connect')}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => {
          const monitor = monitors.find((item) => item.app?.id === account.id);
          return (
            <Apps_Account_Card
              key={account.id}
              avatar={account.displayName ?? 'AP'}
              title={account.displayName ?? t('apps.customApp.title')}
              meta={account.appHost ?? ''}
              chips={
                monitor ? <span className={`Apps_chip ${MONITOR_CHIP[monitor.status]}`}>{t(`apps.customApp.monitor.states.${monitor.status}`)}</span> : undefined
              }
              onOpen={() => navigate(`/MyHomeLab/Apps/Custom/${account.id}`)}
            />
          );
        })
      ) : (
        <Apps_Empty_Card label={t('apps.customApp.connect')} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.customApp.monitorNote')}</p>

      {connecting && (
        <Custom_App_Account_Modal
          onClose={() => setConnecting(false)}
          onSaved={() => {
            setConnecting(false);
            fetchConnectedAccounts();
            fetchMonitors();
          }}
        />
      )}
    </Apps_Page>
  );
};

export default Custom_App_Accounts;
