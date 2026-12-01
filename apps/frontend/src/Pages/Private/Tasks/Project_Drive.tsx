import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useDriveLinks } from '../../../Hooks/GoogleDrive/useDriveLinks';
import { driveKindKey } from '../../../Hooks/GoogleDrive/driveKinds';
import Project_Drive_Browser from './Project_Drive_Browser';
import * as Icon from '../../../Imports/icons';
import './Project_Drive.scss';

interface Project_Drive_Props {
  projectId: string;
}

const Project_Drive = ({ projectId }: Project_Drive_Props) => {
  const { t } = useTranslation('tasks');
  const { connectedAccounts, loading } = useConnectedAccounts('GOOGLE_DRIVE');
  const { links, saving, addLink, removeLink } = useDriveLinks(projectId);
  const [chosenAccountId, setChosenAccountId] = useState('');
  const accountId = chosenAccountId || connectedAccounts[0]?.id || '';
  const emailOf = (id: string) => connectedAccounts.find((account) => account.id === id)?.emailAddress ?? '';

  if (loading) return null;

  if (!connectedAccounts.length) {
    return (
      <div className='Server_Modal_Field'>
        <label>{t('settings.drive.title')}</label>
        <span className='Server_Modal_Hint Project_Drive_Connect'>
          {t('settings.drive.noAccount')} <Link to='/MyHomeLab/Apps/GoogleDrive'>{t('settings.drive.connect')}</Link>
        </span>
      </div>
    );
  }

  return (
    <div className='Server_Modal_Field Project_Drive'>
      <label>{t('settings.drive.title')}</label>
      {connectedAccounts.length > 1 && (
        <Global_Dropdown
          value={accountId}
          options={connectedAccounts.map((account) => ({ value: account.id, label: account.emailAddress ?? account.id }))}
          onChange={setChosenAccountId}
        />
      )}
      <Project_Drive_Browser
        accountId={accountId}
        links={links.filter((link) => link.accountId === accountId)}
        saving={saving}
        onLink={(fileId) => void addLink(accountId, fileId)}
        onUnlink={(id) => void removeLink(id)}
      />
      <span className='Server_Modal_Hint'>{t('settings.drive.hint')}</span>

      <span className='Project_Drive_Subtitle'>{t('settings.drive.linked')}</span>
      <div className='Project_Settings_List'>
        {links.length === 0 && <span className='Server_Modal_Hint'>{t('settings.drive.noLinks')}</span>}
        {links.map((link) => (
          <div key={link.id} className='Project_Settings_Row Project_Drive_Linked'>
            <span className='Project_Drive_Kind'>{t(`addons:apps.googleDrive.kinds.${driveKindKey(link.mimeType)}`)}</span>
            <span className='Project_Settings_Name static' title={link.name}>
              {link.name}
            </span>
            {connectedAccounts.length > 1 && <span className='Project_Drive_Account'>{emailOf(link.accountId)}</span>}
            <button type='button' className='danger' disabled={saving} onClick={() => void removeLink(link.id)} aria-label={t('settings.remove')}>
              <Icon.Close />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Project_Drive;
