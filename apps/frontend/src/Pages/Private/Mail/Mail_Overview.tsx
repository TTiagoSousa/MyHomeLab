import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailOverview } from '../../../Hooks/Mail/mailTypes';
import type { Sidebar_Label } from './Mail_Sidebar';

interface Mail_Overview_Props {
  overview: MailOverview | null;
  labels: Sidebar_Label[];
  activeKey: string;
  query: string;
  onUnread: () => void;
  onToday: () => void;
  onStarred: () => void;
  onLabel: (label: Sidebar_Label) => void;
}

const Mail_Overview = ({ overview, labels, activeKey, query, onUnread, onToday, onStarred, onLabel }: Mail_Overview_Props) => {
  const { t } = useTranslation('mail');
  const figure = (value: number | undefined) => (overview ? (value ?? 0).toLocaleString() : '–');
  const lastSegment = (name: string) => name.split('/').filter(Boolean).pop() ?? name;

  return (
    <div className='Mail_Overview'>
      <button type='button' className={`Mail_Stat primary${query === 'is:unread' ? ' active' : ''}`} onClick={onUnread}>
        <span className='Mail_Stat_Icon'><Icon.Inbox /></span>
        <strong>{figure(overview?.unread)}</strong>
        <span>{t('overview.unread')}</span>
      </button>
      <button type='button' className={`Mail_Stat${query.startsWith('after:') ? ' active' : ''}`} onClick={onToday}>
        <span className='Mail_Stat_Icon'><Icon.Mail /></span>
        <strong>{figure(overview?.today)}</strong>
        <span>{t('overview.today')}</span>
      </button>
      <button type='button' className={`Mail_Stat${activeKey === 'folder:STARRED' ? ' active' : ''}`} onClick={onStarred}>
        <span className='Mail_Stat_Icon'><Icon.Star /></span>
        <strong>{figure(overview?.starred)}</strong>
        <span>{t('overview.starred')}</span>
      </button>
      <div className='Mail_Overview_Labels' aria-label={t('overview.busiest')}>
        <span className='Mail_Overview_Caption'>{t('overview.busiest')}</span>
        <div className='Mail_Overview_Chips'>
          {labels.length ? (
            labels.map((label) => (
              <button
                key={label.key}
                type='button'
                className={`Mail_Label_Chip button${activeKey === label.key ? ' active' : ''}`}
                style={label.color ? { ['--label-color' as string]: label.color } : undefined}
                onClick={() => onLabel(label)}
                title={label.name}
              >
                <span>{lastSegment(label.name)}</span>
                <strong>{label.unread}</strong>
              </button>
            ))
          ) : (
            <span className='Mail_Overview_None'>{t('overview.noBusy')}</span>
          )}
        </div>
      </div>
    </div>
  );
};

export default Mail_Overview;
