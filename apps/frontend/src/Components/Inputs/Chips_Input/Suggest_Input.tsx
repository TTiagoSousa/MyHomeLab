import { useState } from 'react';
import Global_Input from '../Global_Input/Global_Input';
import type { Chip_Suggestion } from './Chips_Input';
import './Chips_Input.scss';

interface Suggest_Input_Props {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  suggestions: Chip_Suggestion[];
}

const MAX_SHOWN = 8;

const Suggest_Input = ({ id, value, onChange, placeholder, suggestions }: Suggest_Input_Props) => {
  const [focused, setFocused] = useState(false);

  const query = value.trim().toLowerCase();
  const shown = suggestions
    .filter((suggestion) => suggestion.value.toLowerCase() !== query)
    .filter((suggestion) => !query || suggestion.value.toLowerCase().includes(query))
    .sort((a, b) => Number(b.value.toLowerCase().startsWith(query)) - Number(a.value.toLowerCase().startsWith(query)))
    .slice(0, MAX_SHOWN);

  return (
    <div className='Suggest_Input'>
      <Global_Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete='off'
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {focused && shown.length > 0 && (
        <ul className='Chips_Input_suggestions' role='listbox'>
          {shown.map((suggestion) => (
            <li key={suggestion.value}>
              <button type='button' onMouseDown={(event) => event.preventDefault()} onClick={() => onChange(suggestion.value)}>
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

export default Suggest_Input;
