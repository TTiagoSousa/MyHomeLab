import { useTranslation } from 'react-i18next';
import Chips_Input from '../../Inputs/Chips_Input/Chips_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import type { Email_Rule_Suggestions } from '../../../Hooks/EmailRule/useEmailRuleSuggestions';
import type { ConditionLogic, MailKind, MatchType } from '../../../Hooks/EmailRule/useEmailRules';
import type { Attachment_Choice, Rule_Form } from './ruleForm';

const ATTACHMENT_CHOICES: Attachment_Choice[] = ['any', 'yes', 'no'];

interface Email_Rule_Conditions_Props {
  form: Rule_Form;
  set: (changes: Partial<Rule_Form>) => void;
  suggestions: Email_Rule_Suggestions;
}

const Email_Rule_Conditions = ({ form, set, suggestions }: Email_Rule_Conditions_Props) => {
  const { t } = useTranslation('email');

  const options = (values: string[], group: string) => values.map((value) => ({ value, label: t(`form.${group}.${value}`) }));
  const senderSuggestions = suggestions.senders.map((sender) => ({
    value: sender.address,
    label: sender.name && sender.name !== sender.address ? `${sender.name} · ${sender.address}` : sender.address,
    hint: t('form.senderCount', { count: sender.count }),
  }));
  const chips = (id: string, key: 'fromContains' | 'subjectContains' | 'keywords' | 'excludeKeywords', placeholder?: string) => (
    <Chips_Input
      id={id}
      values={form[key]}
      onChange={(values) => set({ [key]: values })}
      placeholder={placeholder}
      removeLabel={t('form.removeValue')}
      suggestions={key === 'fromContains' ? senderSuggestions : undefined}
    />
  );

  return (
    <div className='Email_Rule_Form_Modal_Column'>
      <div className='Email_Rule_Form_Modal_Section'>{t('form.sections.when')}</div>

      <div className='Email_Rule_Form_Modal_Field'>
        <label htmlFor='email-rule-from'>{t('form.from')}</label>
        {chips('email-rule-from', 'fromContains', t('form.fromPlaceholder'))}
        <span className='Email_Rule_Form_Modal_Hint'>{t('form.chipsHint')}</span>
      </div>

      <div className='Email_Rule_Form_Modal_Field'>
        <label htmlFor='email-rule-subject'>{t('form.subject')}</label>
        {chips('email-rule-subject', 'subjectContains', t('form.subjectPlaceholder'))}
      </div>

      <div className='Email_Rule_Form_Modal_Field'>
        <label htmlFor='email-rule-keywords'>{t('form.keywords')}</label>
        {chips('email-rule-keywords', 'keywords')}
        <span className='Email_Rule_Form_Modal_Hint'>{t('form.keywordsHint')}</span>
      </div>

      <div className='Email_Rule_Form_Modal_Field'>
        <label htmlFor='email-rule-exclude-keywords'>{t('form.excludeKeywords')}</label>
        {chips('email-rule-exclude-keywords', 'excludeKeywords')}
      </div>

      <div className='Email_Rule_Form_Modal_Row'>
        <div className='Email_Rule_Form_Modal_Field'>
          <span className='Email_Rule_Form_Modal_Label'>{t('form.hasAttachment')}</span>
          <div className='Email_Rule_Pills fill' role='radiogroup'>
            {ATTACHMENT_CHOICES.map((choice) => (
              <button
                key={choice}
                type='button'
                role='radio'
                aria-checked={form.hasAttachment === choice}
                className={form.hasAttachment === choice ? 'active' : ''}
                onClick={() => set({ hasAttachment: choice })}
              >
                {t(`form.hasAttachmentOptions.${choice}`)}
              </button>
            ))}
          </div>
        </div>
        <div className='Email_Rule_Form_Modal_Field'>
          <label>{t('form.mailKind')}</label>
          <Global_Dropdown
            value={form.mailKind}
            options={options(['ANY', 'BULK', 'DIRECT'], 'mailKindOptions')}
            onChange={(value) => set({ mailKind: value as MailKind })}
            searchable={false}
          />
        </div>
      </div>
      <span className='Email_Rule_Form_Modal_Hint'>{t('form.mailKindHint')}</span>

      <div className='Email_Rule_Form_Modal_Row'>
        <div className='Email_Rule_Form_Modal_Field'>
          <label>{t('form.conditionLogic')}</label>
          <Global_Dropdown
            value={form.conditionLogic}
            options={options(['ALL', 'ANY'], 'conditionLogicOptions')}
            onChange={(value) => set({ conditionLogic: value as ConditionLogic })}
            searchable={false}
          />
        </div>
        <div className='Email_Rule_Form_Modal_Field'>
          <label>{t('form.matchType')}</label>
          <Global_Dropdown
            value={form.matchType}
            options={options(['CONTAINS', 'EXACT', 'REGEX'], 'matchTypeOptions')}
            onChange={(value) => set({ matchType: value as MatchType })}
            searchable={false}
          />
        </div>
      </div>
    </div>
  );
};

export default Email_Rule_Conditions;
