import { emailRuleAutoName, type EmailRuleAutoNameFields } from '@myhomelab/shared';
import i18n from '../../i18n';

export const ruleDisplayName = (rule: EmailRuleAutoNameFields & { name: string }) =>
  rule.name === emailRuleAutoName(rule)
    ? emailRuleAutoName(rule, {
        from: i18n.t('email:rules.autoName.from'),
        subject: i18n.t('email:rules.autoName.subject'),
        bulk: i18n.t('email:rules.autoName.bulk'),
        fallback: i18n.t('email:rules.autoName.fallback'),
      })
    : rule.name;
