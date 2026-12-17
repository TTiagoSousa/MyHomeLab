import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailAction, MailAttachment, MailLabel, MailMessage, MailThread } from '../../../Hooks/Mail/mailTypes';
import Mail_Message from './Mail_Message';

interface Mail_Reader_Props {
  thread: MailThread | null;
  loading: boolean;
  error: string;
  labels: MailLabel[];
  busy: boolean;
  onAction: (action: MailAction) => void;
  onReply: (message: MailMessage, all: boolean) => void;
  onForward: (message: MailMessage) => void;
  onLabels: () => void;
  onAskJarvis: () => void;
  onDownload: (messageId: string, attachment: MailAttachment) => void;
  onClose: () => void;
}

const Mail_Reader = ({ thread, loading, error, labels, busy, onAction, onReply, onForward, onLabels, onAskJarvis, onDownload, onClose }: Mail_Reader_Props) => {
  const { t } = useTranslation('mail');
  const [opened, setOpened] = useState<string[]>([]);

  if (!thread) {
    return (
      <aside className='Mail_Reader empty'>
        <button type='button' className='Mail_Icon_Button Mail_Reader_Back Mail_Reader_Empty_Back' onClick={onClose} aria-label={t('reader.back')} title={t('reader.back')}>
          <Icon.Chevron />
        </button>
        {loading ? (
          <span className='Mail_Reader_Hint'>{t('reader.loading')}</span>
        ) : (
          <>
            <Icon.Mail />
            <span className='Mail_Reader_Title'>{error || t('reader.empty')}</span>
            <span className='Mail_Reader_Hint'>{t('reader.shortcuts')}</span>
          </>
        )}
      </aside>
    );
  }

  const last = thread.messages[thread.messages.length - 1];
  const starred = thread.labelIds.includes('STARRED');
  const inInbox = thread.labelIds.includes('INBOX');
  const inTrash = thread.labelIds.includes('TRASH');
  const userLabels = labels.filter((label) => label.type === 'user' && thread.labelIds.includes(label.id));
  const isOpen = (message: MailMessage, index: number) =>
    index === thread.messages.length - 1 || message.unread || opened.includes(message.id);
  const toggle = (id: string) => setOpened((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  return (
    <aside className={`Mail_Reader${loading ? ' refreshing' : ''}`}>
      <div className='Mail_Reader_Bar'>
        <button type='button' className='Mail_Icon_Button Mail_Reader_Back' onClick={onClose} aria-label={t('reader.back')} title={t('reader.back')}>
          <Icon.Chevron />
        </button>
        <div className='Mail_Reader_Tools'>
          {inTrash ? (
            <button type='button' className='Mail_Icon_Button' onClick={() => onAction('untrash')} disabled={busy} title={t('reader.untrash')} aria-label={t('reader.untrash')}>
              <Icon.Inbox />
            </button>
          ) : (
            <>
              <button type='button' className='Mail_Icon_Button' onClick={() => onAction(inInbox ? 'archive' : 'inbox')} disabled={busy} title={t(inInbox ? 'reader.archive' : 'reader.inbox')} aria-label={t(inInbox ? 'reader.archive' : 'reader.inbox')}>
                {inInbox ? <Icon.Archive /> : <Icon.Inbox />}
              </button>
              <button type='button' className='Mail_Icon_Button' onClick={() => onAction('trash')} disabled={busy} title={t('reader.trash')} aria-label={t('reader.trash')}>
                <Icon.Trash />
              </button>
            </>
          )}
          <span className='Mail_Tools_Gap' />
          <button type='button' className='Mail_Icon_Button' onClick={() => onAction('unread')} disabled={busy} title={t('reader.unread')} aria-label={t('reader.unread')}>
            <Icon.Mail />
          </button>
          <button type='button' className={`Mail_Icon_Button${starred ? ' starred' : ''}`} onClick={() => onAction(starred ? 'unstar' : 'star')} disabled={busy} title={t(starred ? 'reader.unstar' : 'reader.star')} aria-label={t(starred ? 'reader.unstar' : 'reader.star')} aria-pressed={starred}>
            <Icon.Star filled={starred} />
          </button>
          <button type='button' className='Mail_Text_Button' onClick={onLabels} disabled={busy}>
            {t('reader.labels')}
          </button>
          <button type='button' className='Mail_Text_Button jarvis' onClick={onAskJarvis}>
            <Icon.Spark />
            <span>{t('reader.askJarvis')}</span>
          </button>
        </div>
        <button type='button' className='Mail_Icon_Button Mail_Reader_Close' onClick={onClose} aria-label={t('reader.close')} title={t('reader.close')}>
          <Icon.Close />
        </button>
      </div>

      <div className='Mail_Reader_Scroll'>
        <div className='Mail_Reader_Heading'>
          <h2>{thread.subject || t('reader.noSubject')}</h2>
          <div className='Mail_Reader_Meta'>
            <span>{t('reader.messages', { count: thread.messages.length })}</span>
            {userLabels.map((label) => (
              <span key={label.id} className='Mail_Label_Chip' style={label.color ? { ['--label-color' as string]: label.color } : undefined}>
                {label.name}
              </span>
            ))}
          </div>
        </div>

        <div className='Mail_Messages'>
          {thread.messages.map((message, index) => (
            <Mail_Message
              key={message.id}
              message={message}
              ownEmail={thread.email}
              expanded={isOpen(message, index)}
              onToggle={() => toggle(message.id)}
              onDownload={(attachment) => onDownload(message.id, attachment)}
            />
          ))}
        </div>

        {last && (
          <div className='Mail_Reply_Bar'>
            <button type='button' onClick={() => onReply(last, false)}>
              <Icon.Reply />
              <span>{t('reader.reply')}</span>
            </button>
            <button type='button' onClick={() => onReply(last, true)}>
              <Icon.Reply />
              <span>{t('reader.replyAll')}</span>
            </button>
            <button type='button' onClick={() => onForward(last)}>
              <Icon.Forward />
              <span>{t('reader.forward')}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};

export default Mail_Reader;
