import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import { MAIL_LABEL_COLORS, type MailLabel } from '../../../Hooks/Mail/mailTypes';

interface Mail_Label_Editor_Props {
  accounts: { id: string; email: string }[];
  accountId: string;
  label: MailLabel | null;
  busy: boolean;
  onSave: (accountId: string, payload: { name: string; color: string | null }, labelId?: string) => Promise<boolean>;
  onDelete: (accountId: string, labelId: string) => Promise<boolean>;
  onClose: () => void;
}

const Mail_Label_Editor = ({ accounts, accountId, label, busy, onSave, onDelete, onClose }: Mail_Label_Editor_Props) => {
  const { t } = useTranslation('mail');
  const [account, setAccount] = useState(accountId);
  const [name, setName] = useState(label?.name ?? '');
  const [color, setColor] = useState<string | null>(label?.color ?? null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    if (await onSave(account, { name: name.trim(), color }, label?.id)) onClose();
  };

  const remove = async () => {
    if (!label) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    if (await onDelete(account, label.id)) onClose();
  };

  return (
    <div className='Mail_Modal_Overlay' onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className='Mail_Modal' role='dialog' aria-modal='true' aria-label={t(label ? 'labels.editTitle' : 'labels.newTitle')}>
        <header className='Mail_Modal_Head'>
          <span>{t(label ? 'labels.editTitle' : 'labels.newTitle')}</span>
          <button type='button' className='Mail_Icon_Button' onClick={onClose} aria-label={t('labels.cancel')}>
            <Icon.Close />
          </button>
        </header>
        <div className='Mail_Modal_Body'>
          {accounts.length > 1 && (
            <label className='Mail_Field'>
              <span>{t('labels.account')}</span>
              <select value={account} onChange={(event) => setAccount(event.target.value)} disabled={Boolean(label)}>
                {accounts.map((item) => (
                  <option key={item.id} value={item.id}>{item.email}</option>
                ))}
              </select>
            </label>
          )}
          <label className='Mail_Field'>
            <span>{t('labels.name')}</span>
            <input
              value={name}
              autoFocus
              maxLength={225}
              placeholder={t('labels.namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && void save()}
            />
          </label>
          <div className='Mail_Field'>
            <span>{t('labels.color')}</span>
            <div className='Mail_Swatches' role='radiogroup' aria-label={t('labels.color')}>
              <button type='button' role='radio' aria-checked={!color} className={`Mail_Swatch none${!color ? ' active' : ''}`} onClick={() => setColor(null)} title={t('labels.noColor')} aria-label={t('labels.noColor')} />
              {MAIL_LABEL_COLORS.map((value) => (
                <button key={value} type='button' role='radio' aria-checked={color === value} aria-label={value} className={`Mail_Swatch${color === value ? ' active' : ''}`} style={{ background: value }} onClick={() => setColor(value)} />
              ))}
            </div>
          </div>
          {label && <p className='Mail_Modal_Hint'>{t('labels.deleteHint')}</p>}
        </div>
        <footer className='Mail_Modal_Foot'>
          {label ? (
            <button type='button' className={`Mail_Text_Button${confirmDelete ? ' danger' : ''}`} onClick={() => void remove()} disabled={busy}>
              <Icon.Trash />
              <span>{confirmDelete ? t('labels.confirmDelete') : t('labels.delete')}</span>
            </button>
          ) : (
            <span />
          )}
          <div className='Mail_Modal_Actions'>
            <button type='button' className='Mail_Text_Button' onClick={onClose}>{t('labels.cancel')}</button>
            <button type='button' className='Mail_Primary' onClick={() => void save()} disabled={busy || !name.trim()}>
              {t(label ? 'labels.save' : 'labels.create')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default Mail_Label_Editor;
