import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailLabel, MailThreadItem } from '../../../Hooks/Mail/mailTypes';
import { formatListDate, initialsOf, parseAddress } from './mailFormat';

interface Mail_Row_Props {
  thread: MailThreadItem;
  selected: boolean;
  active: boolean;
  showRecipient: boolean;
  accountTone: string | null;
  accountEmail: string;
  labels: MailLabel[];
  onOpen: () => void;
  onSelect: () => void;
  onStar: () => void;
}

const Mail_Row = ({ thread, selected, active, showRecipient, accountTone, accountEmail, labels, onOpen, onSelect, onStar }: Mail_Row_Props) => {
  const { t } = useTranslation('mail');
  const recipient = thread.to ? parseAddress(thread.to.split(',')[0]).name : '';
  const who = showRecipient ? t('list.to', { to: recipient }) : thread.from;
  const userLabels = labels.filter((label) => label.type === 'user' && thread.labelIds.includes(label.id)).slice(0, 3);
  const draft = thread.labelIds.includes('DRAFT');

  return (
    <li className={`Mail_Row${thread.unread ? ' unread' : ''}${selected ? ' selected' : ''}${active ? ' active' : ''}`}>
      <label className='Mail_Row_Check' title={t('list.select')}>
        <input type='checkbox' checked={selected} onChange={onSelect} aria-label={t('list.select')} />
        <span className='Mail_Avatar' style={accountTone ? { ['--account-tone' as string]: accountTone } : undefined}>
          {initialsOf(showRecipient ? recipient : thread.from)}
        </span>
      </label>
      <button type='button' className='Mail_Row_Body' onClick={onOpen}>
        <span className='Mail_Row_Top'>
          <span className='Mail_Row_From'>
            {who}
            {thread.messageCount > 1 && <span className='Mail_Row_Count'>{thread.messageCount}</span>}
            {draft && <span className='Mail_Row_Draft'>{t('list.draft')}</span>}
          </span>
          <span className='Mail_Row_Date'>
            {thread.hasAttachments && <Icon.Paperclip />}
            {formatListDate(thread.date)}
          </span>
        </span>
        <span className='Mail_Row_Subject'>{thread.subject || t('reader.noSubject')}</span>
        <span className='Mail_Row_Snippet'>{thread.snippet}</span>
        {(userLabels.length > 0 || accountTone) && (
          <span className='Mail_Row_Tags'>
            {accountTone && (
              <span className='Mail_Row_Account' style={{ ['--account-tone' as string]: accountTone }}>
                {accountEmail}
              </span>
            )}
            {userLabels.map((label) => (
              <span key={label.id} className='Mail_Label_Chip' style={label.color ? { ['--label-color' as string]: label.color } : undefined}>
                {label.name}
              </span>
            ))}
          </span>
        )}
      </button>
      <button type='button' className={`Mail_Row_Star${thread.starred ? ' on' : ''}`} onClick={onStar} aria-pressed={thread.starred} aria-label={t(thread.starred ? 'list.unstar' : 'list.star')} title={t(thread.starred ? 'list.unstar' : 'list.star')}>
        <Icon.Star filled={thread.starred} />
      </button>
    </li>
  );
};

export default Mail_Row;
