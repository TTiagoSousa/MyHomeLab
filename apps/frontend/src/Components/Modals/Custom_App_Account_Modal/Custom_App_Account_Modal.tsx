import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../App_Location_Fields/App_Location_Fields';

interface Custom_App_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
}

const isWebAddress = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

const Custom_App_Account_Modal = ({ onClose, onSaved }: Custom_App_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [serverId, setServerId] = useState('');
  const [vmid, setVmid] = useState('');
  const { createCustomAppAccount, loading } = useConnectedAccount();

  const urlInvalid = baseUrl.trim().length > 0 && !isWebAddress(baseUrl);
  const canSave = displayName.trim().length > 0 && isWebAddress(baseUrl) && serverId.length > 0;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createCustomAppAccount({
      displayName: displayName.trim(),
      baseUrl: baseUrl.trim(),
      serverConnectionId: serverId,
      guestVmid: vmid ? Number(vmid) : undefined,
    });
    if (success) onSaved();
  };

  return (
    <div className='Forgejo_Account_Modal_Overlay' onClick={onClose}>
      <div className='Forgejo_Account_Modal' onClick={(e) => e.stopPropagation()}>
        <span className='Forgejo_Account_Modal_Title'>{t('customAppModal.title')}</span>

        <div className='Forgejo_Account_Modal_Field'>
          <label>{t('customAppModal.name')}</label>
          <Global_Input id='custom-app-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('customAppModal.namePlaceholder')} />
        </div>

        <div className='Forgejo_Account_Modal_Field'>
          <label>{t('customAppModal.url')}</label>
          <Global_Input id='custom-app-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t('customAppModal.urlPlaceholder')} />
          <span className='Forgejo_Account_Modal_Hint'>
            {t(urlInvalid ? 'customAppModal.urlInvalid' : 'customAppModal.urlHint')}
          </span>
        </div>

        <div className='Forgejo_Account_Modal_Location'>
          <App_Location_Fields
            serverId={serverId}
            vmid={vmid}
            onChange={(nextServerId, nextVmid) => {
              setServerId(nextServerId);
              setVmid(nextVmid);
            }}
            className='Forgejo_Account_Modal_Location_Fields'
            fieldClassName='Forgejo_Account_Modal_Field'
            errorClassName='Forgejo_Account_Modal_Hint error'
          />
          <span className='Forgejo_Account_Modal_Hint'>{t('customAppModal.locationHint')}</span>
        </div>

        <div className='Forgejo_Account_Modal_Actions'>
          <button className='Cancel_Button' onClick={onClose} disabled={loading}>
            {t('common:actions.cancel')}
          </button>
          <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
            {t('customAppModal.save')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Custom_App_Account_Modal;
