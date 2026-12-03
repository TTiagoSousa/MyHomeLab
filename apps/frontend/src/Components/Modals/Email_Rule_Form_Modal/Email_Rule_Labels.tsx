import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import Suggest_Input from '../../Inputs/Chips_Input/Suggest_Input';
import type { Email_Rule_Suggestions } from '../../../Hooks/EmailRule/useEmailRuleSuggestions';
import type { EmailRuleLabelPath, LabelMode } from '../../../Hooks/EmailRule/useEmailRules';
import { emptyLabelPath, type Rule_Form } from './ruleForm';
import type { ReactNode } from 'react';

interface Email_Rule_Labels_Props {
  form: Rule_Form;
  set: (changes: Partial<Rule_Form>) => void;
  suggestions: Email_Rule_Suggestions;
  children?: ReactNode;
}

const Email_Rule_Labels = ({ form, set, suggestions, children }: Email_Rule_Labels_Props) => {
  const { t } = useTranslation('email');

  const modeOptions = ['ALL_LEVELS', 'LEAF_ONLY'].map((value) => ({ value, label: t(`form.labelModeOptions.${value}`) }));
  const fromRules = new Set(suggestions.paths.map((entry) => entry.path.toLowerCase()));
  const pathSuggestions = [
    ...suggestions.paths.map((entry) => ({ value: entry.path, label: entry.path, hint: t('form.pathFromRules', { count: entry.rules }) })),
    ...suggestions.labels
      .filter((label) => !fromRules.has(label.toLowerCase()))
      .map((label) => ({ value: label, label, hint: t('form.pathFromGmail') })),
  ];

  const updatePath = (index: number, changes: Partial<EmailRuleLabelPath>) =>
    set({ labelPaths: form.labelPaths.map((entry, position) => (position === index ? { ...entry, ...changes } : entry)) });

  return (
    <div className='Email_Rule_Form_Modal_Column Email_Rule_Form_Modal_Labels'>
      <div className='Email_Rule_Form_Modal_Section'>{t('form.sections.labels')}</div>

      <div className='Email_Rule_Form_Modal_Paths'>
        {form.labelPaths.map((entry, index) => (
          <div className='Email_Rule_Form_Modal_Path_Row' key={index}>
            <Suggest_Input
              id={`email-rule-path-${index}`}
              value={entry.path}
              onChange={(path) => updatePath(index, { path })}
              placeholder={t('form.pathPlaceholder')}
              suggestions={pathSuggestions}
            />
            <button
              type='button'
              className='Email_Rule_Form_Modal_Path_Remove'
              onClick={() => set({ labelPaths: form.labelPaths.filter((_, position) => position !== index) })}
              aria-label={t('form.removePath')}
            >
              ×
            </button>
            <div className='Email_Rule_Form_Modal_Path_Mode'>
              <Global_Dropdown
                value={entry.labelMode}
                options={modeOptions}
                onChange={(value) => updatePath(index, { labelMode: value as LabelMode })}
                searchable={false}
              />
            </div>
          </div>
        ))}
        <button type='button' className='Email_Rule_Form_Modal_Path_Add' onClick={() => set({ labelPaths: [...form.labelPaths, emptyLabelPath()] })}>
          {t('form.addPath')}
        </button>
      </div>
      <span className='Email_Rule_Form_Modal_Hint'>{t('form.pathsHint')}</span>
      {children}
    </div>
  );
};

export default Email_Rule_Labels;
