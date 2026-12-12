import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAssistant } from '../../../Hooks/Assistant/useAssistant';
import { useStructureConversation } from '../../../Hooks/Structure/useStructureConversation';
import Doc_Editor from '../../../Components/Doc_Editor/Doc_Editor';
import { chatMarkdown } from '../Assistant/chatMarkdown';
import * as Icon from '../../../Imports/icons';

interface Structure_Chat_Props {
  houseId: string;
  onReply: () => void;
}

const Structure_Chat = ({ houseId, onReply }: Structure_Chat_Props) => {
  const { t } = useTranslation('structure');
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const { conversationId, opening, openConversation } = useStructureConversation(houseId);
  const { messages, loading, sendMessage } = useAssistant(conversationId, () => undefined);
  const listRef = useRef<HTMLDivElement>(null);
  const wasLoading = useRef(false);

  useEffect(() => {
    setOpen(false);
  }, [houseId]);

  useEffect(() => {
    if (wasLoading.current && !loading) onReply();
    wasLoading.current = loading;
  }, [loading]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length, loading, open]);

  const toggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    await openConversation();
  };

  const send = () => {
    if (!conversationId || !text.trim()) return;
    void sendMessage(text.trim());
    setText('');
  };

  return (
    <div className={`Structure_Chat${open ? ' open' : ''}`}>
      {open && (
        <section className='Structure_Chat_panel' aria-label={t('chat.title')}>
          <div className='Structure_Chat_head'>
            <span className='Structure_Chat_title'>
              <Icon.Chat />
              {t('chat.title')}
            </span>
            <span className='Structure_Chat_actions'>
              {conversationId && (
                <button type='button' onClick={() => navigate(`/MyHomeLab/Assistant?c=${conversationId}`)}>
                  {t('chat.openInAssistant')}
                </button>
              )}
              <button type='button' className='Structure_Chat_close' aria-label={t('chat.close')} onClick={() => setOpen(false)}>
                <Icon.Close />
              </button>
            </span>
          </div>

          <div className='Structure_Chat_list' ref={listRef}>
            {!messages.length && !loading && <p className='Structure_Chat_empty'>{opening ? t('chat.opening') : t('chat.empty')}</p>}
            {messages.map((message) => (
              <div key={message.id} className={`Structure_Chat_msg ${message.role === 'user' ? 'me' : 'ai'}`}>
                {message.role === 'user' ? (
                  <span className='Structure_Chat_text'>{message.text}</span>
                ) : (
                  <div className='Structure_Chat_text rich'>
                    <Doc_Editor value={chatMarkdown(message.text)} compact />
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className='Structure_Chat_msg ai typing' role='status'>
                <span className='Structure_Chat_dots' aria-hidden='true'>
                  <i />
                  <i />
                  <i />
                </span>
                {t('chat.thinking')}
              </div>
            )}
          </div>

          <form
            className='Structure_Chat_form'
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <textarea
              value={text}
              rows={2}
              maxLength={2000}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.placeholder')}
              disabled={!conversationId}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
            />
            <button type='submit' aria-label={t('chat.send')} disabled={!conversationId || !text.trim()}>
              <Icon.Send />
            </button>
          </form>
        </section>
      )}

      <button type='button' className='Structure_Chat_bubble' aria-label={open ? t('chat.close') : t('chat.open')} aria-expanded={open} onClick={() => void toggle()}>
        {open ? <Icon.Close /> : <Icon.Chat />}
        {loading && !open && <span className='Structure_Chat_badge' aria-hidden='true' />}
      </button>
    </div>
  );
};

export default Structure_Chat;
