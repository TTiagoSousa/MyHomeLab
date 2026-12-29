import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import Media_App_Account_Modal from '../../../Components/Modals/Media_App_Account_Modal/Media_App_Account_Modal';
import { Apps_Account_Card, Apps_Empty_Card, Apps_Page } from './appsShared';
import { MEDIA_APPS, type Media_App_Kind } from './mediaApps';

const Media_App_Accounts = ({ kind }: { kind: Media_App_Kind }) => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const app = MEDIA_APPS[kind];
  const { connectedAccounts, fetchConnectedAccounts } = useConnectedAccounts(kind);
  const [connecting, setConnecting] = useState(false);

  return (
    <Apps_Page title={app.name} onAdd={() => setConnecting(true)} addLabel={t('apps.media.connect', { app: app.name })}>
      {connectedAccounts.length ? (
        connectedAccounts.map((account) => (
          <Apps_Account_Card
            key={account.id}
            avatar={account.displayName ?? app.name}
            title={account.displayName ?? app.name}
            meta={account.appHost ?? ''}
            chips={account.appLatestVersion ? <span className='Apps_chip update'>{t('apps.media.updateChip', { version: account.appLatestVersion })}</span> : undefined}
            onOpen={() => navigate(`${app.path}/${account.id}`)}
          />
        ))
      ) : (
        <Apps_Empty_Card label={t('apps.media.connect', { app: app.name })} onAdd={() => setConnecting(true)} />
      )}
      <p className='Apps_section_note'>{t('apps.media.workflowNote', { app: app.name })}</p>

      {connecting && (
        <Media_App_Account_Modal
          kind={kind}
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

export default Media_App_Accounts;
