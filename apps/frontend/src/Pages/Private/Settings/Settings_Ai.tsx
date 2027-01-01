import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Settings_Cards.scss';
import { useAiProviders } from '../../../Hooks/Ai/useAiProviders';
import { CLAUDE_API, CLAUDE_CODE } from '../../../Constants/aiProviders';
import Ai_Key_Modal from '../../../Components/Modals/Ai_Key_Modal/Ai_Key_Modal';
import Settings_Ai_Models from './Settings_Ai_Models';
import { dateLocale } from '../../../i18n';
import Settings_Ai_Usage from './Settings_Ai_Usage';
import Settings_Ai_Limit from './Settings_Ai_Limit';
import Settings_Ai_Mode from './Settings_Ai_Mode';
import { useClaudeCodeLimit } from '../../../Hooks/Ai/useClaudeCodeLimit';

const Settings_Ai = () => {
  const { t } = useTranslation('settings');
  const { providers, status, checking, saving, fetchStatus, saveKey, removeKey, saveModels } = useAiProviders();
  const [editing, setEditing] = useState<'claude-code' | 'claude-api' | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmRemoveApi, setConfirmRemoveApi] = useState(false);
  const [choosingModels, setChoosingModels] = useState(false);
  const [choosingApiModels, setChoosingApiModels] = useState(false);
  const code = providers.find((entry) => entry.provider === 'claude-code');
  const api = providers.find((entry) => entry.provider === 'claude-api');
  const { limit, saving: savingLimit, fetchLimit, saveLimit, saveMode } = useClaudeCodeLimit();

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

  const handleRemoveApi = async () => {
    if (!confirmRemoveApi) {
      setConfirmRemoveApi(true);
      return;
    }
    setConfirmRemoveApi(false);
    await removeKey('claude-api');
    await fetchLimit();
  };

  const saveApiKey = async (key: string) => {
    const failure = await saveKey('claude-api', key);
    if (!failure) await fetchLimit();
    return failure;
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
          <div className={`Settings_card${code.isActive ? ' active' : ''}`}>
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
              <button type='button' onClick={() => setEditing('claude-code')}>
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

        {api && (
          <div className={`Settings_card${api.isActive ? ' active' : ''}`}>
            <span className='Settings_card_mark'>A</span>

            <div className='Settings_card_text'>
              <span className='Settings_card_name'>
                {CLAUDE_API.name}
                <span className={`Settings_card_tag${api.configured ? ' on' : ''}`}>{api.configured ? t('ai.api.ready') : t('ai.api.noKey')}</span>
              </span>
              <span className='Settings_card_key'>{api.configured ? `${CLAUDE_API.keyPrefix}••••${api.keyHint}` : t('ai.api.noKey')}</span>
              <span className='Settings_card_detail'>{t('ai.modelsSummary', { main: api.models.main, agent: api.models.agent })}</span>
              <span className='Settings_card_detail'>{t('ai.api.cost')}</span>
            </div>

            <div className='Settings_card_actions'>
              <button type='button' onClick={() => setChoosingApiModels(!choosingApiModels)}>
                {t('ai.models')}
              </button>
              <button type='button' onClick={() => setEditing('claude-api')}>
                {api.configured ? t('ai.api.replaceKey') : t('ai.api.addKey')}
              </button>
              {api.configured && (
                <button type='button' className={`danger${confirmRemoveApi ? ' confirm' : ''}`} onClick={() => void handleRemoveApi()}>
                  {confirmRemoveApi ? t('ai.confirmRemove') : t('ai.api.removeKey')}
                </button>
              )}
            </div>

            {choosingApiModels && (
              <Settings_Ai_Models entry={api} onSave={(models) => saveModels('claude-api', models)} onClose={() => setChoosingApiModels(false)} />
            )}
          </div>
        )}
      </div>

      {limit && <Settings_Ai_Mode limit={limit} saving={savingLimit} onSave={saveMode} />}

      {limit && <Settings_Ai_Limit key={limit.maxClaudeCodeRuns} limit={limit} saving={savingLimit} onSave={saveLimit} />}

      <Settings_Ai_Usage />

      {editing === 'claude-code' && code && (
        <Ai_Key_Modal
          provider={CLAUDE_CODE}
          replacing={!code.usesMachineLogin}
          saving={saving}
          onSave={(key) => saveKey('claude-code', key)}
          onClose={() => setEditing(null)}
        />
      )}

      {editing === 'claude-api' && api && (
        <Ai_Key_Modal
          provider={CLAUDE_API}
          replacing={api.configured}
          saving={saving}
          onSave={saveApiKey}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

export default Settings_Ai;
