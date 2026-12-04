import { useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import './Chips_Input.scss';

export interface Chip_Suggestion {
  value: string;
  label: string;
  hint?: string;
}

interface Chips_Input_Props {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  suggestions?: Chip_Suggestion[];
  removeLabel: string;
}

const MAX_SHOWN = 8;

const splitValues = (text: string) =>
  text
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);

const Chips_Input = ({ id, values, onChange, placeholder, suggestions = [], removeLabel }: Chips_Input_Props) => {
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);

  const add = (incoming: string[]) => {
    const known = new Set(values.map((value) => value.toLowerCase()));
    const fresh = incoming.filter((value) => {
      const key = value.toLowerCase();
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    if (fresh.length) onChange([...values, ...fresh]);
    setDraft('');
  };

  const remove = (index: number) => onChange(values.filter((_, position) => position !== index));

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && draft.trim()) {
      event.preventDefault();
      add(splitValues(draft));
    } else if (event.key === 'Backspace' && !draft && values.length) {
      remove(values.length - 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    if (!/\r?\n/.test(text.trim())) return;
    event.preventDefault();
    add(splitValues(`${draft}\n${text}`));
  };

  const query = draft.trim().toLowerCase();
  const shown = suggestions
    .filter((suggestion) => !values.some((value) => value.toLowerCase() === suggestion.value.toLowerCase()))
    .filter((suggestion) => !query || suggestion.value.toLowerCase().includes(query) || suggestion.label.toLowerCase().includes(query))
    .slice(0, MAX_SHOWN);

  return (
    <div className={`Chips_Input${focused ? ' focused' : ''}`}>
      <div className='Chips_Input_box' onClick={() => document.getElementById(id)?.focus()}>
        {values.map((value, index) => (
          <span key={`${value}-${index}`} className='Chips_Input_chip'>
            {value}
            <button
              type='button'
              aria-label={`${removeLabel}: ${value}`}
              onClick={(event) => {
                event.stopPropagation();
                remove(index);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          placeholder={values.length ? '' : placeholder}
          autoComplete='off'
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (draft.trim()) add(splitValues(draft));
          }}
        />
      </div>
      {focused && shown.length > 0 && (
        <ul className='Chips_Input_suggestions' role='listbox'>
          {shown.map((suggestion) => (
            <li key={suggestion.value}>
              <button type='button' onMouseDown={(event) => event.preventDefault()} onClick={() => add([suggestion.value])}>
                <span>{suggestion.label}</span>
                {suggestion.hint && <span className='Chips_Input_hint'>{suggestion.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Chips_Input;
