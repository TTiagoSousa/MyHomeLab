import { useRef, useState, type ReactNode } from 'react';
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

interface Account_Picker_Props {
  accounts: { value: string; label: string }[];
  selected: string[];
  onChange: (selected: string[]) => void;
  textKeys?: string;
}

export const Account_Picker = ({ accounts, selected, onChange, textKeys = 'panel.gmail' }: Account_Picker_Props) => {
  const { t } = useTranslation('workflows');
  const chosen = selected.filter((id) => accounts.some((account) => account.value === id));
  const [only, setOnly] = useState(chosen.length > 0);

  const chooseMode = (mode: string) => {
    if (mode === 'all') {
      setOnly(false);
      onChange([]);
      return;
    }
    setOnly(true);
    onChange(chosen.length ? chosen : accounts.map((account) => account.value));
  };

  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((value) => value !== id) : [...chosen, id]);

  return (
    <div className='Workflow_Accounts'>
      <Segmented
        options={[
          { value: 'all', label: t(`${textKeys}.allAccounts`, { count: accounts.length }) },
          { value: 'only', label: t(`${textKeys}.onlyThese`) },
        ]}
        value={only ? 'only' : 'all'}
        onChange={chooseMode}
      />
      {only && (
        <>
          <div className='Workflow_Account_List'>
            {accounts.map((account) => {
              const on = chosen.includes(account.value);
              return (
                <label key={account.value} className={`Workflow_Account${on ? ' on' : ''}`}>
                  <input type='checkbox' checked={on} onChange={() => toggle(account.value)} />
                  <span className='Workflow_Account_initial' aria-hidden='true'>
                    {account.label.charAt(0).toUpperCase()}
                  </span>
                  <span className='Workflow_Account_email'>{account.label}</span>
                </label>
              );
            })}
          </div>
          <span className={`Workflow_Account_count${chosen.length ? '' : ' warn'}`}>
            {chosen.length ? t(`${textKeys}.chosenCount`, { count: chosen.length, total: accounts.length }) : t(`${textKeys}.noneChosen`)}
          </span>
        </>
      )}
    </div>
  );
};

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
  addLabel?: string;
}

export const Docs_Picker = ({ docs, selected, onChange, addLabel }: Docs_Picker_Props) => {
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
      <Global_Dropdown value='' onChange={(id) => onChange([...selected, id])} options={available} placeholder={addLabel ?? t('panel.addDoc')} searchable maxVisibleOptions={8} />
    </div>
  );
};
