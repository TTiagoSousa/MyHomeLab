import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDriveLinks } from '../../../Hooks/GoogleDrive/useDriveLinks';
import { driveKindKey } from '../../../Hooks/GoogleDrive/driveKinds';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import * as Icon from '../../../Imports/icons';
import { Apps_Section } from './appsShared';

interface Props {
  accounts: ConnectedAccount[];
  accountId?: string;
}

const projectSettingsPath = (projectId: string) => `/MyHomeLab/Projects?project=${encodeURIComponent(projectId)}&settings=drive`;

const Google_Drive_Links = ({ accounts, accountId }: Props) => {
  const { t } = useTranslation('addons');
  const { links: allLinks, loading } = useDriveLinks();
  const links = accountId ? allLinks.filter((link) => link.accountId === accountId) : allLinks;
  const emailOf = (id: string) => accounts.find((account) => account.id === id)?.emailAddress ?? '';

  return (
    <Apps_Section icon={<Icon.GoogleDrive />} title={t('apps.googleDrive.links.title')} description={t('apps.googleDrive.links.description')}>
      {!loading && !links.length ? (
        <p className='Drive_Links_Empty'>{t('apps.googleDrive.links.empty')}</p>
      ) : (
        <ul className='Drive_Links_List'>
          {links.map((link) => (
            <li key={link.id}>
              <span className='Drive_Links_Kind'>{t(`apps.googleDrive.kinds.${driveKindKey(link.mimeType)}`)}</span>
              <span className='Drive_Links_Name' title={link.name}>
                {link.name}
                {accounts.length > 1 && <span className='Drive_Links_Account'>{emailOf(link.accountId)}</span>}
              </span>
              <span className='Drive_Links_Project'>{link.project.name}</span>
              <Link className='Drive_Links_Open' to={projectSettingsPath(link.project.id)}>
                {t('apps.googleDrive.links.openProject')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Apps_Section>
  );
};

export default Google_Drive_Links;
