import { useTranslation } from 'react-i18next';
import type { Drive_Link } from '../../../Hooks/GoogleDrive/useDriveLinks';
import { useDriveBrowser, type Drive_Crumb } from '../../../Hooks/GoogleDrive/useDriveBrowser';
import { driveKindKey } from '../../../Hooks/GoogleDrive/driveKinds';
import * as Icon from '../../../Imports/icons';

interface Project_Drive_Browser_Props {
  accountId: string;
  links: Drive_Link[];
  saving: boolean;
  onLink: (fileId: string) => void;
  onUnlink: (linkId: string) => void;
}

const Project_Drive_Browser = ({ accountId, links, saving, onLink, onUnlink }: Project_Drive_Browser_Props) => {
  const { t } = useTranslation('tasks');
  const { folderId, breadcrumb, items, nextPageToken, loading, error, openFolder, loadMore } = useDriveBrowser(accountId);
  const linkOf = (fileId: string) => links.find((link) => link.fileId === fileId);
  const crumbName = (crumb: Drive_Crumb) => (crumb.kind ? t(`settings.drive.${crumb.kind}`) : crumb.name);
  const insideLinked = breadcrumb.some((crumb) => !crumb.kind && linkOf(crumb.id));
  const atTop = folderId === 'root' || folderId === 'shared';

  return (
    <div className='Project_Drive_Browser'>
      <div className='Project_Drive_Places'>
        {(['root', 'shared'] as const).map((place) => (
          <button key={place} type='button' className={atTop && folderId === place ? 'active' : ''} disabled={loading} onClick={() => void openFolder(place)}>
            {t(`settings.drive.${place}`)}
          </button>
        ))}
      </div>

      <nav className='Project_Drive_Crumbs' aria-label={t('settings.drive.path')}>
        {breadcrumb.map((crumb, index) => (
          <span key={`${crumb.id}-${index}`}>
            {index > 0 && <span className='Project_Drive_Separator'>/</span>}
            <button type='button' disabled={loading || index === breadcrumb.length - 1} onClick={() => void openFolder(crumb.id)}>
              {crumbName(crumb)}
            </button>
          </span>
        ))}
      </nav>

      {insideLinked && <span className='Server_Modal_Hint'>{t('settings.drive.insideLinked')}</span>}
      {error && <span className='Server_Modal_Hint Project_Drive_Error'>{error}</span>}

      <ul className='Project_Drive_Items'>
        {!loading && !error && items.length === 0 && <li className='Project_Drive_Empty'>{t('settings.drive.emptyFolder')}</li>}
        {items.map((item) => {
          const link = linkOf(item.id);
          return (
            <li key={item.id}>
              <span className='Project_Drive_Kind'>{t(`addons:apps.googleDrive.kinds.${driveKindKey(item.mimeType)}`)}</span>
              {item.isFolder ? (
                <button type='button' className='Project_Drive_Open' title={item.name} disabled={loading} onClick={() => void openFolder(item.id)}>
                  <Icon.Folder />
                  <span>{item.name}</span>
                </button>
              ) : (
                <span className='Project_Drive_Name' title={item.name}>
                  {item.name}
                </span>
              )}
              <button
                type='button'
                className={link ? 'Project_Drive_Toggle linked' : 'Project_Drive_Toggle'}
                disabled={saving}
                onClick={() => (link ? onUnlink(link.id) : onLink(item.id))}
              >
                {link ? t('settings.drive.linkedItem') : t('settings.drive.link')}
              </button>
            </li>
          );
        })}
      </ul>

      {loading && <span className='Server_Modal_Hint'>{t('settings.drive.loading')}</span>}
      {nextPageToken && !loading && (
        <button type='button' className='Project_Drive_More' onClick={() => void loadMore()}>
          {t('settings.drive.more')}
        </button>
      )}
    </div>
  );
};

export default Project_Drive_Browser;
