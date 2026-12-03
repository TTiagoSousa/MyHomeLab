import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { Claude_Code_Limit } from '../../../Hooks/Ai/useClaudeCodeLimit';
import './Settings_Ai_Limit.scss';

interface Settings_Ai_Limit_Props {
  limit: Claude_Code_Limit;
  saving: boolean;
  onSave: (maxClaudeCodeRuns: number) => Promise<boolean>;
}

const RUN_LIMITS = ['1', '2', '3', '4', '5', '6'];

const Settings_Ai_Limit = ({ limit, saving, onSave }: Settings_Ai_Limit_Props) => {
  const { t } = useTranslation('settings');
  const [maxRuns, setMaxRuns] = useState(String(limit.maxClaudeCodeRuns));
  const changed = maxRuns !== String(limit.maxClaudeCodeRuns);

  return (
    <div className='Ai_Limit'>
      <div className='Ai_Limit_Row'>
        <div className='Ai_Limit_Text'>
          <span>{t('claudeCodeLimit.title')}</span>
          <span className='Settings_card_detail'>
            {t('claudeCodeLimit.hint')} {t('claudeCodeLimit.now', limit.claudeCode)}
          </span>
        </div>
        <Global_Dropdown
          id='ai-max-runs'
          value={maxRuns}
          onChange={setMaxRuns}
          options={RUN_LIMITS.map((value) => ({ value, label: value }))}
          disabled={saving}
        />
      </div>

      <div className='Settings_card_actions Ai_Limit_Actions'>
        <button type='button' className='primary' onClick={() => void onSave(Number(maxRuns))} disabled={saving || !changed}>
          {t('claudeCodeLimit.save')}
        </button>
      </div>
    </div>
  );
};

export default Settings_Ai_Limit;
