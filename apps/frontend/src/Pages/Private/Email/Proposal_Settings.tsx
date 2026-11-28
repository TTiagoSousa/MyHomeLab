import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import { useNavigate } from 'react-router-dom';
import type { ConnectedAccount } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';

interface Proposal_Settings_Props {
  account: ConnectedAccount;
  onSave: (changes: { autoImplementProposalsAfterDays?: number | null }) => Promise<boolean>;
}

const Proposal_Settings = ({ account, onSave }: Proposal_Settings_Props) => {
  const { t } = useTranslation('email');
  const [days, setDays] = useState(account.autoImplementProposalsAfterDays?.toString() ?? '');

  const navigate = useNavigate();

  const saveDays = async () => {
    const trimmed = days.trim();
    const parsed = trimmed === '' ? null : Math.round(Number(trimmed));
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 1 || parsed > 60)) {
      setDays(account.autoImplementProposalsAfterDays?.toString() ?? '');
      return;
    }
    if (parsed === account.autoImplementProposalsAfterDays) return;
    await onSave({ autoImplementProposalsAfterDays: parsed });
  };

  return (
    <div className='Apps_fields'>
      <p className='Apps_section_note Gmail_hint'>
        {t('account.proposalsCron')}{' '}
        <button type='button' className='Gmail_link' onClick={() => navigate(`/MyHomeLab/Apps/Gmail/${account.id}/Cron`)}>
          {t('account.openCron')}
        </button>
      </p>

      <div className='Apps_field'>
        <label htmlFor={`auto-implement-${account.id}`}>{t('account.autoImplement')}</label>
        <div className='Apps_frequency'>
          <Global_Input
            id={`auto-implement-${account.id}`}
            type='number'
            value={days}
            placeholder={t('account.autoImplementNever')}
            onChange={(e) => setDays(e.target.value)}
            onBlur={saveDays}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </div>
      </div>

      <p className='Apps_section_note Gmail_hint'>{t('account.autoImplementHint')}</p>
    </div>
  );
};

export default Proposal_Settings;
