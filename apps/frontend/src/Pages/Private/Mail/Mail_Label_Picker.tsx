import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailLabel } from '../../../Hooks/Mail/mailTypes';

interface Mail_Label_Picker_Props {
  labels: MailLabel[];
  current: string[][];
  busy: boolean;
  onApply: (add: string[], remove: string[]) => Promise<boolean>;
  onClose: () => void;
}

type Mark = 'all' | 'some' | 'none';

const Mail_Label_Picker = ({ labels, current, busy, onApply, onClose }: Mail_Label_Picker_Props) => {
  const { t } = useTranslation('mail');
  const [filter, setFilter] = useState('');
  const initial = (id: string): Mark => {
    const count = current.filter((labelIds) => labelIds.includes(id)).length;
    return count === 0 ? 'none' : count === current.length ? 'all' : 'some';
  };
  const [marks, setMarks] = useState<Record<string, Mark>>(() => Object.fromEntries(labels.map((label) => [label.id, initial(label.id)])));

  const shown = labels.filter((label) => label.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const toggle = (id: string) => setMarks((state) => ({ ...state, [id]: state[id] === 'all' ? 'none' : 'all' }));

  const apply = async () => {
    const add = labels.filter((label) => marks[label.id] === 'all' && initial(label.id) !== 'all').map((label) => label.id);
    const remove = labels.filter((label) => marks[label.id] === 'none' && initial(label.id) !== 'none').map((label) => label.id);
    if (!add.length && !remove.length) return onClose();
    if (await onApply(add, remove)) onClose();
  };

  return (
    <div className='Mail_Modal_Overlay' onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className='Mail_Modal tall' role='dialog' aria-modal='true' aria-label={t('labels.applyTitle')}>
        <header className='Mail_Modal_Head'>
          <span>{t('labels.applyTitle')}</span>
          <button type='button' className='Mail_Icon_Button' onClick={onClose} aria-label={t('labels.cancel')}>
            <Icon.Close />
          </button>
        </header>
        <div className='Mail_Modal_Body'>
          <label className='Mail_Picker_Search'>
            <Icon.Search />
            <input value={filter} autoFocus placeholder={t('labels.filterPlaceholder')} onChange={(event) => setFilter(event.target.value)} />
          </label>
          <ul className='Mail_Picker_List'>
            {shown.map((label) => (
              <li key={label.id}>
                <label className={`Mail_Picker_Item ${marks[label.id]}`}>
                  <input
                    type='checkbox'
                    checked={marks[label.id] === 'all'}
                    ref={(input) => {
                      if (input) input.indeterminate = marks[label.id] === 'some';
                    }}
                    onChange={() => toggle(label.id)}
                  />
                  <span className='Mail_Label_Dot' style={label.color ? { background: label.color } : undefined} />
                  <span>{label.name}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className='Mail_Sidebar_Empty'>{t('labels.none')}</li>}
          </ul>
        </div>
        <footer className='Mail_Modal_Foot'>
          <span />
          <div className='Mail_Modal_Actions'>
            <button type='button' className='Mail_Text_Button' onClick={onClose}>{t('labels.cancel')}</button>
            <button type='button' className='Mail_Primary' onClick={() => void apply()} disabled={busy}>{t('labels.applyDone')}</button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default Mail_Label_Picker;
