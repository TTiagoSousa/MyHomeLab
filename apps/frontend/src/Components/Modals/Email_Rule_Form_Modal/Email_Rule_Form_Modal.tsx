import { useState } from 'react';
import { EMAIL_RULE_NAME_MAX_LENGTH } from '@myhomelab/shared';
import { useTranslation } from 'react-i18next';
import './Email_Rule_Form_Modal.scss';
import '../../Inputs/Chips_Input/Chips_Input.scss';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useEmailRule, type EmailRulePayload } from '../../../Hooks/EmailRule/useEmailRule';
import { useEmailRuleSuggestions } from '../../../Hooks/EmailRule/useEmailRuleSuggestions';
import { useEmailRulePreview } from '../../../Hooks/EmailRule/useEmailRulePreview';
import type { EmailRule } from '../../../Hooks/EmailRule/useEmailRules';
import Email_Rule_Conditions from './Email_Rule_Conditions';
import Email_Rule_Actions from './Email_Rule_Actions';
import Email_Rule_Labels from './Email_Rule_Labels';
import Email_Rule_Test from './Email_Rule_Test';
import { duplicateRules, toRuleForm, toRulePayload, type Rule_Form } from './ruleForm';
import { ruleSummary } from './ruleSummary';

interface Email_Rule_Form_Modal_Props {
  accountId: string;
  existingRule: EmailRule | null;
  otherRules?: EmailRule[];
  onClose: () => void;
  onSaved: () => void;
  onSubmit?: (payload: EmailRulePayload) => Promise<boolean>;
}

const Email_Rule_Form_Modal = ({ accountId, existingRule, otherRules = [], onClose, onSaved, onSubmit }: Email_Rule_Form_Modal_Props) => {
  const { createEmailRule, updateEmailRule, loading } = useEmailRule(accountId);
  const { suggestions } = useEmailRuleSuggestions(accountId);
  const { preview, testing, error: testError, testRule, clearPreview } = useEmailRulePreview(accountId);
  const { t } = useTranslation('email');
  const [form, setForm] = useState<Rule_Form>(() => toRuleForm(existingRule));

  const set = (changes: Partial<Rule_Form>) => {
    setForm((current) => ({ ...current, ...changes }));
    clearPreview();
  };

  const duplicates = duplicateRules(form, otherRules);

  const handleSave = async () => {
    const payload = toRulePayload(form);
    const success = onSubmit
      ? await onSubmit(payload)
      : existingRule
        ? await updateEmailRule(existingRule.id, payload)
        : await createEmailRule(payload);
    if (success) onSaved();
  };

  return (
    <div className='Email_Rule_Form_Modal_Overlay' onClick={onClose}>
      <div className='Email_Rule_Form_Modal' role='dialog' aria-modal='true' onClick={(event) => event.stopPropagation()}>
        <div className='Email_Rule_Form_Modal_Head'>
          <span className='Email_Rule_Form_Modal_Title'>{t(existingRule ? 'form.titleEdit' : 'form.titleNew')}</span>
          <div className='Email_Rule_Form_Modal_Name'>
            <Global_Input
              id='email-rule-name'
              ariaLabel={t('form.name')}
              value={form.name}
              onChange={(event) => set({ name: event.target.value })}
              placeholder={t('form.namePlaceholder')}
              maxLength={EMAIL_RULE_NAME_MAX_LENGTH}
            />
          </div>
          <button type='button' className='Email_Rule_Form_Modal_Close' onClick={onClose} aria-label={t('common:actions.close')}>
            ×
          </button>
        </div>

        <div className='Email_Rule_Form_Modal_Body'>
          <div className='Email_Rule_Form_Modal_Columns'>
            <Email_Rule_Conditions form={form} set={set} suggestions={suggestions} />
            <Email_Rule_Actions form={form} set={set} />
            <Email_Rule_Labels form={form} set={set} suggestions={suggestions}>
              <div className='Email_Rule_Form_Modal_Section'>{t('form.sections.check')}</div>
              <p className='Email_Rule_Form_Modal_Summary'>
                <span>{t('summary.title')}</span>
                {ruleSummary(form, t)}
              </p>
              {duplicates.map(({ rule, senders }) => (
                <p key={rule.id} className='Email_Rule_Form_Modal_Warning'>
                  {t('form.duplicate', { senders: senders.join(', '), name: rule.name })}
                </p>
              ))}
              <Email_Rule_Test preview={preview} error={testError} />
            </Email_Rule_Labels>
          </div>
        </div>

        <div className='Email_Rule_Form_Modal_Foot'>
          <div className='Email_Rule_Form_Modal_Actions'>
            <button type='button' className='Cancel_Button' onClick={() => void testRule(toRulePayload(form))} disabled={testing}>
              {testing ? t('form.test.running') : t('form.test.button')}
            </button>
            <span className='Email_Rule_Form_Modal_Spacer' />
            <button type='button' className='Cancel_Button' onClick={onClose} disabled={loading}>
              {t('common:actions.cancel')}
            </button>
            <button type='button' className='Save_Button' onClick={handleSave} disabled={loading}>
              {t('common:actions.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Email_Rule_Form_Modal;
