import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Forgejo_Account_Modal/Forgejo_Account_Modal.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccount';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Github_Account_Modal_Props {
  onClose: () => void;
  onSaved: () => void;
  initialName?: string;
}

const Github_Account_Modal = ({ onClose, onSaved, initialName = '' }: Github_Account_Modal_Props) => {
  const { t } = useTranslation('addons');
  const [displayName, setDisplayName] = useState(initialName);
  const [token, setToken] = useState('');
  const { createGithubAccount, loading } = useConnectedAccount();

  const canSave = token.trim().length >= 20;

  const handleSave = async () => {
    if (!canSave) return;
    const success = await createGithubAccount({
      displayName: displayName.trim() || undefined,
      token: token.trim(),
    });
    if (success) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Forgejo_Account_Modal_Overlay' className='Forgejo_Account_Modal' onClose={onClose}>
      <span className='Forgejo_Account_Modal_Title'>{t('githubModal.title')}</span>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('githubModal.name')}</label>
        <Global_Input id='github-account-name' value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('githubModal.namePlaceholder')} />
      </div>

      <div className='Forgejo_Account_Modal_Field'>
        <label>{t('githubModal.token')}</label>
        <Global_Input id='github-account-token' type='password' value={token} onChange={(e) => setToken(e.target.value)} placeholder={t('githubModal.tokenPlaceholder')} />
        <span className='Forgejo_Account_Modal_Hint'>{t('githubModal.tokenHint')}</span>
        <span className='Forgejo_Account_Modal_Hint'>{t('githubModal.permissionsHint')}</span>
      </div>

      <div className='Forgejo_Account_Modal_Actions'>
        <button className='Cancel_Button' onClick={onClose} disabled={loading}>
          {t('common:actions.cancel')}
        </button>
        <button className='Save_Button' onClick={handleSave} disabled={loading || !canSave}>
          {t('githubModal.connect')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Github_Account_Modal;
