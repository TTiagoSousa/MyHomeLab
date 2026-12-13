import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import App_Location_Fields from '../../App_Location_Fields/App_Location_Fields';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Pbs_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialUrl?: string;
  initialTokenId?: string;
  initialFingerprint?: string;
}

const TOKEN_ID_PATTERN = /^[^\s@!:]+@[^\s@!:]+![A-Za-z0-9][A-Za-z0-9._-]*$/;

const Pbs_Account_Modal = ({ onClose, onSaved, initialUrl = '', initialTokenId = '', initialFingerprint = '' }: Pbs_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState('');
  const [serverId, setServerId] = useState('');
  const [vmid, setVmid] = useState('');
  const [baseUrl, setBaseUrl] = useState(initialUrl);
  const [tokenId, setTokenId] = useState(initialTokenId);
  const [tokenSecret, setTokenSecret] = useState('');
  const [fingerprint, setFingerprint] = useState(initialFingerprint);
  const { createPbsAccount, loading } = useConnectedAccount();

  const tokenIdValid = TOKEN_ID_PATTERN.test(tokenId.trim());
  const canSave = baseUrl.trim().length > 0 && tokenIdValid && tokenSecret.trim().length >= 10;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createPbsAccount({
      serverConnectionId: serverId || undefined,
      guestVmid: serverId && vmid ? Number(vmid) : undefined,
      displayName: displayName.trim() || undefined,
      baseUrl: baseUrl.trim(),
      tokenId: tokenId.trim(),
      tokenSecret: tokenSecret.trim(),
      fingerprint: fingerprint.trim() || undefined,
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('pbsModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('pbsModal.name')}</label>
        <Global_Input id='pbs-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('pbsModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('pbsModal.url')}</label>
        <Global_Input id='pbs-account-url' value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t('pbsModal.urlPlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('pbsModal.tokenId')}</label>
        <Global_Input id='pbs-account-token-id' value={tokenId} onChange={(e) => setTokenId(e.target.value)} placeholder={t('pbsModal.tokenIdPlaceholder')} />
        <span className={tokenId.trim() && !tokenIdValid ? 'Forgejo_Account_Modal_Hint error' : 'Forgejo_Account_Modal_Hint'}>
          {tokenId.trim() && !tokenIdValid ? t('pbsModal.tokenIdInvalid') : t('pbsModal.tokenIdHint')}
        </span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('pbsModal.tokenSecret')}</label>
        <Global_Input id='pbs-account-token-secret' type='password' value={tokenSecret} onChange={(e) => setTokenSecret(e.target.value)} />
        <span className='Forgejo_Account_Modal_Hint'>{t('pbsModal.tokenSecretHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('pbsModal.fingerprint')}</label>
        <Global_Input id='pbs-account-fingerprint' value={fingerprint} onChange={(e) => setFingerprint(e.target.value)} placeholder={t('pbsModal.fingerprintPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>{t('pbsModal.fingerprintHint')}</span>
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
        <span className='Forgejo_Account_Modal_Hint'>{t('apps.account.location.connectHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('pbsModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Pbs_Account_Modal;
