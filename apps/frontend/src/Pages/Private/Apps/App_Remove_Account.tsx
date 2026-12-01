import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Apps_Section } from './appsShared';
import * as Icon from '../../../Imports/icons';

interface App_Remove_Account_Props {
  name: string;
  removing?: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  children?: ReactNode;
}

const App_Remove_Account = ({ name, removing, confirmLabel, onCancel, onConfirm, children }: App_Remove_Account_Props) => {
  const { t } = useTranslation('addons');

  return (
    <Apps_Section icon={<Icon.Logout />} title={t('apps.appSettings.removePanel.title')} description={t('apps.appSettings.removePanel.description', { name })}>
      <p className='Apps_section_note'>{t('apps.appSettings.removePanel.body')}</p>
      {children}
      <div className='Apps_footer'>
        <button type='button' onClick={onCancel} disabled={removing}>
          {t('apps.cancel')}
        </button>
        <button type='button' className='danger' onClick={() => void onConfirm()} disabled={removing}>
          {confirmLabel ?? t('apps.appSettings.removePanel.confirm')}
        </button>
      </div>
    </Apps_Section>
  );
};

export default App_Remove_Account;
