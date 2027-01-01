import { useTranslation } from 'react-i18next';
import type { Ai_Mode, Claude_Code_Limit } from '../../../Hooks/Ai/useClaudeCodeLimit';
import './Settings_Ai_Mode.scss';

interface Settings_Ai_Mode_Props {
  limit: Claude_Code_Limit;
  saving: boolean;
  onSave: (mode: Ai_Mode) => Promise<void>;
}

const MODES: Ai_Mode[] = ['claude-code', 'claude-api', 'mixed'];

const Settings_Ai_Mode = ({ limit, saving, onSave }: Settings_Ai_Mode_Props) => {
  const { t } = useTranslation('settings');

  return (
    <div className='Ai_Mode'>
      <div className='Ai_Mode_Text'>
        <span>{t('aiMode.title')}</span>
        <span className='Settings_card_detail'>{t('aiMode.hint')}</span>
      </div>

      <div className='Ai_Mode_Options' role='radiogroup' aria-label={t('aiMode.title')}>
        {MODES.map((mode) => {
          const locked = mode !== 'claude-code' && !limit.apiAvailable;
          const chosen = limit.mode === mode;
          return (
            <button
              key={mode}
              type='button'
              role='radio'
              aria-checked={chosen}
              className={`Ai_Mode_Option${chosen ? ' chosen' : ''}`}
              disabled={saving || locked || chosen}
              onClick={() => void onSave(mode)}
            >
              <span className='Ai_Mode_Name'>{t(`aiMode.options.${mode}.name`)}</span>
              <span className='Ai_Mode_Hint'>{t(`aiMode.options.${mode}.hint`)}</span>
            </button>
          );
        })}
      </div>

      {!limit.apiAvailable && <span className='Settings_card_detail'>{t('aiMode.needsKey')}</span>}
    </div>
  );
};

export default Settings_Ai_Mode;
