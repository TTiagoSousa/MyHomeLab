import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailAttachment, MailMessage } from '../../../Hooks/Mail/mailTypes';
import { useTheme } from '../../../Contexts/ThemeContext';
import Mail_Html_Frame from './Mail_Html_Frame';
import { linkParts, prefersOriginal, rememberOriginal, splitQuotedText } from './mailTheme';
import { formatFullDate, formatListDate, formatSize, initialsOf, parseAddress } from './mailFormat';

interface Mail_Message_Props {
  message: MailMessage;
  ownEmail: string;
  expanded: boolean;
  onToggle: () => void;
  onDownload: (attachment: MailAttachment) => void;
}

const Mail_Message = ({ message, ownEmail, expanded, onToggle, onDownload }: Mail_Message_Props) => {
  const { t } = useTranslation('mail');
  const { isDark } = useTheme();
  const [showImages, setShowImages] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [showQuotes, setShowQuotes] = useState(false);
  const [htmlQuotes, setHtmlQuotes] = useState(false);
  const sender = parseAddress(message.from);
  const [original, setOriginal] = useState(() => prefersOriginal(sender.email));
  const plain = message.html ? null : splitQuotedText(message.text || '');
  const hasQuotes = message.html ? htmlQuotes : Boolean(plain?.quoted);
  const darkHtml = isDark && !original;

  const toggleOriginal = () => {
    setOriginal(!original);
    rememberOriginal(sender.email, !original);
  };

  const renderText = (text: string) =>
    linkParts(text).map((part, index) =>
      part.link ? (
        <a key={index} href={part.text} target='_blank' rel='noopener noreferrer'>
          {part.text}
        </a>
      ) : (
        <span key={index}>{part.text}</span>
      ),
    );
  const mine = sender.email.toLowerCase() === ownEmail.toLowerCase();
  const recipients = (value: string) =>
    value
      .split(',')
      .map((item) => parseAddress(item))
      .map((item) => (item.email.toLowerCase() === ownEmail.toLowerCase() ? t('reader.me') : item.name))
      .join(', ');

  if (!expanded) {
    return (
      <button type='button' className='Mail_Message collapsed' onClick={onToggle} aria-label={t('reader.expand', { from: sender.name })}>
        <span className={`Mail_Avatar${mine ? ' mine' : ''}`}>{initialsOf(sender.name)}</span>
        <span className='Mail_Message_From'>{sender.name}</span>
        <span className='Mail_Message_Snippet'>{message.snippet}</span>
        <span className='Mail_Message_Date'>{formatListDate(message.date)}</span>
      </button>
    );
  }

  return (
    <article className='Mail_Message'>
      <header className='Mail_Message_Head' onClick={onToggle}>
        <span className={`Mail_Avatar${mine ? ' mine' : ''}`}>{initialsOf(sender.name)}</span>
        <div className='Mail_Message_Who'>
          <span className='Mail_Message_From'>
            {sender.name}
            {sender.name !== sender.email && <span className='Mail_Message_Email'>{sender.email}</span>}
          </span>
          <span className='Mail_Message_To'>
            {t('reader.to')} {recipients(message.to)}
            {message.cc && ` · ${t('reader.cc')} ${recipients(message.cc)}`}
            {message.bcc && ` · ${t('reader.bcc')} ${recipients(message.bcc)}`}
          </span>
        </div>
        <time className='Mail_Message_Date' dateTime={message.date}>{formatFullDate(message.date)}</time>
      </header>

      {((blocked && !showImages) || (message.html && isDark)) && (
        <div className='Mail_Message_Notice'>
          {blocked && !showImages ? (
            <>
              <span>{t('reader.imagesBlocked')}</span>
              <button type='button' onClick={() => setShowImages(true)}>{t('reader.showImages')}</button>
            </>
          ) : (
            <span />
          )}
          {message.html && isDark && (
            <button type='button' className='Mail_Original_Toggle' onClick={toggleOriginal} aria-pressed={original}>
              {t(original ? 'reader.darkView' : 'reader.originalView')}
            </button>
          )}
        </div>
      )}

      <div className={`Mail_Message_Body${message.html ? (darkHtml ? ' html dark' : ' html light') : ' text'}`}>
        {message.html ? (
          <Mail_Html_Frame html={message.html} showImages={showImages} dark={darkHtml} showQuotes={showQuotes} onBlockedImages={setBlocked} onQuotes={setHtmlQuotes} />
        ) : (
          <div className='Mail_Message_Text'>
            {plain?.body ? renderText(plain.body) : t('reader.emptyBody')}
            {plain?.quoted && showQuotes && <div className='Mail_Message_Quoted'>{renderText(plain.quoted)}</div>}
          </div>
        )}
      </div>

      {hasQuotes && (
        <button type='button' className='Mail_Quotes_Toggle' onClick={() => setShowQuotes(!showQuotes)} aria-expanded={showQuotes}>
          <span aria-hidden='true'>•••</span>
          {t(showQuotes ? 'reader.hideQuoted' : 'reader.showQuoted')}
        </button>
      )}

      {message.attachments.length > 0 && (
        <div className='Mail_Attachments'>
          <span className='Mail_Attachments_Label'>{t('reader.attachments', { count: message.attachments.length })}</span>
          <div className='Mail_Attachments_List'>
            {message.attachments.map((attachment) => (
              <button
                key={attachment.attachmentId}
                type='button'
                className='Mail_Attachment'
                onClick={() => onDownload(attachment)}
                title={t('reader.download', { name: attachment.filename })}
              >
                <Icon.Paperclip />
                <span className='Mail_Attachment_Name'>{attachment.filename}</span>
                <span className='Mail_Attachment_Size'>{formatSize(attachment.size)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
};

export default Mail_Message;
