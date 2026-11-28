import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';

const isWebAddress = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

interface Custom_App_Edit_Props {
  account: ConnectedAccount;
  onSaved: () => void;
}

const Custom_App_Edit = ({ account, onSaved }: Custom_App_Edit_Props) => {
  const { t } = useTranslation('addons');
  const { updateCustomApp, loading } = useConnectedAccount();
  const [displayName, setDisplayName] = useState(account.displayName ?? '');
  const [baseUrl, setBaseUrl] = useState(account.appBaseUrl ?? '');
  const changed = displayName.trim() !== (account.displayName ?? '') || baseUrl.trim() !== (account.appBaseUrl ?? '');
  const canSave = changed && displayName.trim().length > 0 && isWebAddress(baseUrl);

  const save = async () => {
    if (!canSave) return;
    if (await updateCustomApp(account.id, { displayName: displayName.trim(), baseUrl: baseUrl.trim() })) onSaved();
  };

  return (
    <div className='Apps_fields'>
      <div className='Apps_field'>
        <label htmlFor='custom-app-edit-name'>{t('customAppModal.name')}</label>
        <Global_Input id='custom-app-edit-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </div>
      <div className='Apps_field'>
        <label htmlFor='custom-app-edit-url'>{t('customAppModal.url')}</label>
        <Global_Input id='custom-app-edit-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      </div>
      <div className='Apps_footer'>
        <button type='button' className='active' disabled={!canSave || loading} onClick={() => void save()}>
          {t('customAppModal.saveChanges')}
        </button>
      </div>
    </div>
  );
};

export default Custom_App_Edit;
