import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { ComposeDraft } from '../../../Hooks/Mail/mailTypes';
import Mail_Address_Input from './Mail_Address_Input';
import { formatSize, isEmailAddress } from './mailFormat';

interface Mail_Composer_Props {
  initial: ComposeDraft;
  accounts: { id: string; email: string }[];
  suggestions: string[];
  sending: boolean;
  onSend: (draft: ComposeDraft, files: File[]) => Promise<boolean>;
  onClose: () => void;
}

const MAX_BYTES = 25 * 1024 * 1024;

const TITLES: Record<ComposeDraft['mode'], string> = {
  new: 'compose.titleNew',
  reply: 'compose.titleReply',
  replyAll: 'compose.titleReplyAll',
  forward: 'compose.titleForward',
};

const Mail_Composer = ({ initial, accounts, suggestions, sending, onSend, onClose }: Mail_Composer_Props) => {
  const { t } = useTranslation('mail');
  const [draft, setDraft] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [showCopies, setShowCopies] = useState(initial.cc.length > 0 || initial.bcc.length > 0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [problem, setProblem] = useState('');
  const [keepForward, setKeepForward] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const forwardBytes = keepForward ? draft.forwardAttachments.reduce((sum, item) => sum + item.size, 0) : 0;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0) + forwardBytes;
  const dirty = draft.text !== initial.text || draft.subject !== initial.subject || draft.to.join() !== initial.to.join() || files.length > 0;
  const replying = draft.mode === 'reply' || draft.mode === 'replyAll';

  const set = (changes: Partial<ComposeDraft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setProblem('');
  };

  const addFiles = (incoming: FileList | null) => {
    if (!incoming?.length) return;
    setFiles((current) => [...current, ...Array.from(incoming)]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const submit = async () => {
    const all = [...draft.to, ...draft.cc, ...draft.bcc];
    if (!all.length) return setProblem(t('compose.noRecipient'));
    const invalid = all.find((value) => !isEmailAddress(value));
    if (invalid) return setProblem(t('compose.invalid', { value: invalid }));
    if (totalBytes > MAX_BYTES) return setProblem(t('compose.tooBig'));
    if (await onSend({ ...draft, forwardAttachments: keepForward ? draft.forwardAttachments : [] }, files)) onClose();
  };

  const discard = () => {
    if (dirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  return (
    <div className='Mail_Composer' role='dialog' aria-modal='false' aria-label={t(TITLES[draft.mode])}>
      <header className='Mail_Composer_Head'>
        <span>{t(TITLES[draft.mode])}</span>
        <button type='button' className='Mail_Icon_Button' onClick={discard} aria-label={t('compose.discard')} title={t('compose.discard')}>
          <Icon.Close />
        </button>
      </header>

      <div className='Mail_Composer_Fields'>
        <div className='Mail_Address'>
          <label htmlFor='mail-from' className='Mail_Address_Label'>{t('compose.from')}</label>
          <select id='mail-from' className='Mail_From' value={draft.accountId} onChange={(event) => set({ accountId: event.target.value })} disabled={replying || accounts.length < 2}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.email}</option>
            ))}
          </select>
          {!showCopies && (
            <button type='button' className='Mail_Copies_Toggle' onClick={() => setShowCopies(true)}>{t('compose.showCopies')}</button>
          )}
        </div>
        <Mail_Address_Input id='mail-to' label={t('compose.to')} values={draft.to} suggestions={suggestions} autoFocus={!replying} onChange={(to) => set({ to })} />
        {showCopies && (
          <>
            <Mail_Address_Input id='mail-cc' label={t('compose.cc')} values={draft.cc} suggestions={suggestions} onChange={(cc) => set({ cc })} />
            <Mail_Address_Input id='mail-bcc' label={t('compose.bcc')} values={draft.bcc} suggestions={suggestions} onChange={(bcc) => set({ bcc })} />
          </>
        )}
        <div className='Mail_Address'>
          <label htmlFor='mail-subject' className='Mail_Address_Label'>{t('compose.subject')}</label>
          <input id='mail-subject' className='Mail_Subject' value={draft.subject} onChange={(event) => set({ subject: event.target.value })} />
        </div>
      </div>

      <textarea
        ref={bodyRef}
        className='Mail_Composer_Body'
        value={draft.text}
        placeholder={t('compose.body')}
        autoFocus={replying}
        onFocus={(event) => {
          if (replying && event.currentTarget.selectionStart === event.currentTarget.value.length) event.currentTarget.setSelectionRange(0, 0);
        }}
        onChange={(event) => set({ text: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void submit();
        }}
      />

      {(files.length > 0 || draft.forwardAttachments.length > 0) && (
        <div className='Mail_Composer_Files'>
          {draft.forwardAttachments.length > 0 && (
            <label className='Mail_Forward_Keep'>
              <input
                type='checkbox'
                checked={keepForward}
                onChange={() => setKeepForward(!keepForward)}
              />
              <span>{t('compose.keepAttachments', { count: draft.forwardAttachments.length })}</span>
            </label>
          )}
          {files.map((file, index) => (
            <span key={`${file.name}-${index}`} className='Mail_Attachment'>
              <Icon.Paperclip />
              <span className='Mail_Attachment_Name'>{file.name}</span>
              <span className='Mail_Attachment_Size'>{formatSize(file.size)}</span>
              <button type='button' aria-label={`${t('compose.remove')}: ${file.name}`} onClick={() => setFiles(files.filter((_, position) => position !== index))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {problem && <p className='Mail_Composer_Problem' role='alert'>{problem}</p>}

      <footer className='Mail_Composer_Foot'>
        <button type='button' className='Mail_Send' onClick={() => void submit()} disabled={sending}>
          <Icon.Send />
          <span>{sending ? t('compose.sending') : t('compose.send')}</span>
        </button>
        <button type='button' className='Mail_Icon_Button' onClick={() => fileRef.current?.click()} aria-label={t('compose.attach')} title={t('compose.attach')}>
          <Icon.Paperclip />
        </button>
        <input ref={fileRef} type='file' multiple hidden onChange={(event) => addFiles(event.target.files)} />
        {totalBytes > 0 && <span className={`Mail_Composer_Size${totalBytes > MAX_BYTES ? ' over' : ''}`}>{t('compose.size', { size: formatSize(totalBytes) })}</span>}
        <span className='Mail_Tools_Gap' />
        <button type='button' className={`Mail_Text_Button${confirmDiscard ? ' danger' : ''}`} onClick={discard}>
          <Icon.Trash />
          <span>{confirmDiscard ? t('compose.confirmDiscard') : t('compose.discard')}</span>
        </button>
      </footer>
    </div>
  );
};

export default Mail_Composer;
