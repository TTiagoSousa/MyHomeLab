import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isEmailAddress, splitAddresses } from './mailFormat';

interface Mail_Address_Input_Props {
  id: string;
  label: string;
  values: string[];
  suggestions: string[];
  autoFocus?: boolean;
  onChange: (values: string[]) => void;
}

const MAX_SUGGESTIONS = 6;

const Mail_Address_Input = ({ id, label, values, suggestions, autoFocus, onChange }: Mail_Address_Input_Props) => {
  const { t } = useTranslation('mail');
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);

  const add = (text: string) => {
    const incoming = splitAddresses(text).filter((value) => !values.some((known) => known.toLowerCase() === value.toLowerCase()));
    if (incoming.length) onChange([...values, ...incoming]);
    setDraft('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.key === 'Enter' || event.key === ',' || event.key === ';' || event.key === 'Tab') && draft.trim()) {
      if (event.key !== 'Tab') event.preventDefault();
      add(draft);
    } else if (event.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  };

  const query = draft.trim().toLowerCase();
  const shown = query
    ? suggestions.filter((value) => value.toLowerCase().includes(query) && !values.includes(value)).slice(0, MAX_SUGGESTIONS)
    : [];

  return (
    <div className='Mail_Address'>
      <label htmlFor={id} className='Mail_Address_Label'>{label}</label>
      <div className='Mail_Address_Box'>
        {values.map((value) => (
          <span key={value} className={`Mail_Address_Chip${isEmailAddress(value) ? '' : ' invalid'}`} title={isEmailAddress(value) ? value : t('compose.invalid', { value })}>
            {value}
            <button type='button' aria-label={`${t('compose.remove')}: ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}>
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          autoFocus={autoFocus}
          autoComplete='off'
          placeholder={values.length ? '' : t('compose.addressHint')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text');
            if (!/[,;\n]/.test(text)) return;
            event.preventDefault();
            add(`${draft},${text.replace(/\r?\n/g, ',')}`);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (draft.trim()) add(draft);
          }}
        />
      </div>
      {focused && shown.length > 0 && (
        <ul className='Mail_Address_Suggestions' role='listbox'>
          {shown.map((value) => (
            <li key={value}>
              <button type='button' onMouseDown={(event) => event.preventDefault()} onClick={() => add(value)}>
                {value}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Mail_Address_Input;
