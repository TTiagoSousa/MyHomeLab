import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Settings_Cards.scss';
import { useAiProviders } from '../../../Hooks/Ai/useAiProviders';
import { CLAUDE_CODE } from '../../../Constants/aiProviders';
import Ai_Key_Modal from '../../../Components/Modals/Ai_Key_Modal/Ai_Key_Modal';
import Settings_Ai_Models from './Settings_Ai_Models';
import { dateLocale } from '../../../i18n';
import Settings_Ai_Usage from './Settings_Ai_Usage';
import Settings_Ai_Limit from './Settings_Ai_Limit';
import { useClaudeCodeLimit } from '../../../Hooks/Ai/useClaudeCodeLimit';

const Settings_Ai = () => {
  const { t } = useTranslation('settings');
  const { providers, status, checking, saving, fetchStatus, saveKey, removeKey, saveModels } = useAiProviders();
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [choosingModels, setChoosingModels] = useState(false);
  const code = providers.find((entry) => entry.provider === 'claude-code');
  const { limit, saving: savingLimit, fetchLimit, saveLimit } = useClaudeCodeLimit();

  useEffect(() => {
    void fetchStatus();
    void fetchLimit();
  }, []);

  const codeState = !status ? 'unknown' : !status.installed ? 'missing' : status.loggedIn ? 'on' : 'off';

  const formatDate = (date: string) =>
    new Date(date).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

  const handleRemove = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setConfirmRemove(false);
    await removeKey('claude-code');
  };

  return (
    <div className='Settings_section Settings_cards'>
      <div className='Settings_cards_head'>
        <div>
          <div className='Settings_section_title'>{t('ai.title')}</div>
          <p className='Settings_section_description'>{t('ai.description')}</p>
        </div>
      </div>

      <div className='Settings_cards_list'>
        {code && (
          <div className='Settings_card active'>
            <span className='Settings_card_mark'>C</span>

            <div className='Settings_card_text'>
              <span className='Settings_card_name'>
                {CLAUDE_CODE.name}
                <span className={`Settings_card_tag${codeState === 'on' ? ' on' : ''}`}>{t(`ai.state.${codeState}`)}</span>
              </span>
              {status?.installed && (
                <span className='Settings_card_detail'>
                  {t('ai.version', { version: status.version ?? '?' })}
                  {status.loggedIn && status.subscription ? ` · ${t('ai.subscription', { plan: status.subscription })}` : ''}
                  {status.loggedIn && status.expiresAt ? ` · ${t('ai.expires', { date: formatDate(status.expiresAt) })}` : ''}
                </span>
              )}
              <span className='Settings_card_key'>
                {code.needsToken ? t('ai.noToken') : code.usesMachineLogin ? t('ai.machineLogin') : `${CLAUDE_CODE.keyPrefix}••••${code.keyHint}`}
              </span>
              <span className='Settings_card_detail'>{t('ai.modelsSummary', { main: code.models.main, agent: code.models.agent })}</span>
              {codeState === 'missing' && <span className='Settings_card_detail error'>{t('ai.missingHint')}</span>}
              {code.needsToken && <span className='Settings_card_detail error'>{t('ai.tokenHint')}</span>}
              {codeState === 'off' && !code.needsToken && <span className='Settings_card_detail error'>{t('ai.loginHint')}</span>}
            </div>

            <div className='Settings_card_actions'>
              <button type='button' onClick={() => void fetchStatus()} disabled={checking}>
                {checking ? t('ai.checking') : t('ai.check')}
              </button>
              <button type='button' onClick={() => setChoosingModels(!choosingModels)}>
                {t('ai.models')}
              </button>
              <button type='button' onClick={() => setEditing(true)}>
                {code.keyHint ? t('ai.replace') : t('ai.useToken')}
              </button>
              {Boolean(code.keyHint) && (
                <button type='button' className={`danger${confirmRemove ? ' confirm' : ''}`} onClick={() => void handleRemove()}>
                  {confirmRemove ? t('ai.confirmRemove') : t('ai.remove')}
                </button>
              )}
            </div>

            {choosingModels && (
              <Settings_Ai_Models entry={code} onSave={(models) => saveModels('claude-code', models)} onClose={() => setChoosingModels(false)} />
            )}
          </div>
        )}
      </div>

      {limit && <Settings_Ai_Limit key={limit.maxClaudeCodeRuns} limit={limit} saving={savingLimit} onSave={saveLimit} />}

      <Settings_Ai_Usage />

      {editing && code && (
        <Ai_Key_Modal
          provider={CLAUDE_CODE}
          replacing={!code.usesMachineLogin}
          saving={saving}
          onSave={(key) => saveKey('claude-code', key)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
};

export default Settings_Ai;
