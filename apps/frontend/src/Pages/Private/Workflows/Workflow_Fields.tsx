import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { Close } from '../../../Imports/icons';

export interface Data_Source {
  id: string;
  name: string;
  outputs: string[];
}

interface Field_Props {
  label: string;
  hint?: string;
  id?: string;
  children: ReactNode;
}

export const Field = ({ label, hint, id, children }: Field_Props) => (
  <div className='Workflow_Field'>
    {id ? (
      <label className='Workflow_Field_label' htmlFor={id}>
        {label}
      </label>
    ) : (
      <span className='Workflow_Field_label'>{label}</span>
    )}
    {children}
    {hint && <span className='Workflow_Field_hint'>{hint}</span>}
  </div>
);

interface Check_Field_Props {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const Check_Field = ({ id, label, hint, checked, onChange }: Check_Field_Props) => (
  <div className='Workflow_Field'>
    <label className='Workflow_Check' htmlFor={id}>
      <input id={id} type='checkbox' checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
    {hint && <span className='Workflow_Field_hint'>{hint}</span>}
  </div>
);

interface Template_Field_Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  sources: Data_Source[];
  rows?: number;
  placeholder?: string;
  hint?: string;
}

export const Template_Field = ({ id, label, value, onChange, sources, rows = 4, placeholder, hint }: Template_Field_Props) => {
  const { t } = useTranslation('workflows');
  const area = useRef<HTMLTextAreaElement>(null);
  const options = sources.flatMap((source) =>
    source.outputs.map((field) => ({ value: `{{${source.id}.${field}}}`, label: `${source.name} · ${t(`outputs.${field}`, { defaultValue: field })}` })),
  );

  const insert = (token: string) => {
    const element = area.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    onChange(`${value.slice(0, start)}${token}${value.slice(end)}`);
    const caret = start + token.length;
    requestAnimationFrame(() => {
      if (!area.current) return;
      area.current.focus();
      area.current.setSelectionRange(caret, caret);
    });
  };

  return (
    <Field label={label} hint={hint} id={id}>
      <textarea ref={area} id={id} className='Workflow_Text' rows={rows} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      {options.length > 0 && (
        <div className='Workflow_Insert'>
          <Global_Dropdown value='' onChange={insert} options={options} placeholder={t('panel.insertData')} searchable maxVisibleOptions={8} />
        </div>
      )}
    </Field>
  );
};

interface Toggle_Chips_Props {
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

export const Toggle_Chips = ({ options, selected, onChange }: Toggle_Chips_Props) => (
  <div className='Workflow_Chips'>
    {options.map((option) => {
      const on = selected.includes(option.value);
      return (
        <button
          key={option.value}
          type='button'
          aria-pressed={on}
          className={on ? 'on' : ''}
          onClick={() => onChange(on ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

interface Segmented_Props {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}

export const Segmented = ({ options, value, onChange }: Segmented_Props) => (
  <div className='Workflow_Segmented' role='group'>
    {options.map((option) => (
      <button key={option.value} type='button' aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
        {option.label}
      </button>
    ))}
  </div>
);

interface Docs_Picker_Props {
  docs: { id: string; title: string }[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

export const Docs_Picker = ({ docs, selected, onChange }: Docs_Picker_Props) => {
  const { t } = useTranslation('workflows');
  const available = docs.filter((doc) => !selected.includes(doc.id)).map((doc) => ({ value: doc.id, label: doc.title }));

  return (
    <div className='Workflow_Docs'>
      {selected.length > 0 && (
        <div className='Workflow_Chips'>
          {selected.map((id) => (
            <span key={id} className='Workflow_Doc_Chip'>
              {docs.find((doc) => doc.id === id)?.title ?? t('panel.missingDoc')}
              <button type='button' aria-label={t('panel.removeDoc')} onClick={() => onChange(selected.filter((value) => value !== id))}>
                <Close />
              </button>
            </span>
          ))}
        </div>
      )}
      <Global_Dropdown value='' onChange={(id) => onChange([...selected, id])} options={available} placeholder={t('panel.addDoc')} searchable maxVisibleOptions={8} />
    </div>
  );
};
