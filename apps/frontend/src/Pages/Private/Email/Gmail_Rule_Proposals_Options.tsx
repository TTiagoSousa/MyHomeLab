import { useTranslation } from 'react-i18next';
import type { Cron_Options_Panel_Props } from '../Apps/App_Cron_Job';

const MODES = ['approve', 'auto'] as const;

const Gmail_Rule_Proposals_Options = ({ value, onChange, disabled }: Cron_Options_Panel_Props) => {
  const { t } = useTranslation('addons');
  const mode = value.mode === 'auto' ? 'auto' : 'approve';

  return (
    <div className='Update_Cron_Options'>
      {MODES.map((option) => (
        <label key={option} className='Update_Cron_Options_check'>
          <input
            type='radio'
            name='gmail-rule-proposals-mode'
            checked={mode === option}
            onChange={() => onChange({ ...value, mode: option })}
            disabled={disabled}
          />
          <span>
            {t(`cronJobs.gmailRuleProposals.${option}`)}
            <small>{t(`cronJobs.gmailRuleProposals.${option}Hint`)}</small>
          </span>
        </label>
      ))}
    </div>
  );
};

export default Gmail_Rule_Proposals_Options;
