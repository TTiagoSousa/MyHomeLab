import { useTranslation } from 'react-i18next';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { Apps_Section } from './appsShared';
import App_Location from './App_Location';
import * as Icon from '../../../Imports/icons';

interface App_Location_Panel_Props {
  account: ConnectedAccount;
  onSaved: () => void;
}

const App_Location_Panel = ({ account, onSaved }: App_Location_Panel_Props) => {
  const { t } = useTranslation('addons');

  return (
    <Apps_Section icon={<Icon.Server />} title={t('apps.appSettings.items.location.name')} description={t('apps.appSettings.locationPanel.description')}>
      <App_Location account={account} onSaved={onSaved} hideTitle />
    </Apps_Section>
  );
};

export default App_Location_Panel;
