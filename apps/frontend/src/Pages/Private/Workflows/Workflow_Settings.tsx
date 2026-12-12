import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { Check_Field, Docs_Picker, Field } from './Workflow_Fields';
import { quietIncomplete, type Workflow_Draft } from './workflowDraft';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';

interface Workflow_Settings_Props {
  draft: Workflow_Draft;
  options: Workflow_Options;
  onChange: (patch: Partial<Workflow_Draft>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
}

const Workflow_Settings = ({ draft, options, onChange, onDelete, onDuplicate }: Workflow_Settings_Props) => {
  const { t } = useTranslation('workflows');
  const [confirming, setConfirming] = useState(false);

  return (
    <div className='Workflow_Panel_Body'>
      <p className='Workflow_Panel_Hint'>{t('settings.hint')}</p>
      <Field label={t('settings.name')} id='workflow-name'>
        <Global_Input id='workflow-name' value={draft.name} maxLength={120} onChange={(event) => onChange({ name: event.target.value })} />
      </Field>
      <Field label={t('settings.description')} id='workflow-description'>
        <textarea id='workflow-description' className='Workflow_Text' rows={2} value={draft.description} onChange={(event) => onChange({ description: event.target.value })} />
      </Field>
      <Field label={t('settings.project')}>
        <Global_Dropdown
          value={draft.projectId}
          onChange={(projectId) => onChange({ projectId })}
          options={[{ value: '', label: t('filters.none') }, ...options.projects.map((project) => ({ value: project.id, label: project.name }))]}
        />
      </Field>
      <Field label={t('settings.agent')} hint={t('settings.agentHint')}>
        <Global_Dropdown
          value={draft.agentKey}
          onChange={(agentKey) => onChange({ agentKey })}
          options={[{ value: '', label: t('settings.noAgent') }, ...options.agents.map((agent) => ({ value: agent.key, label: agent.name }))]}
        />
      </Field>
      <Field label={t('settings.prompt')} hint={t('settings.promptHint')} id='workflow-prompt'>
        <textarea id='workflow-prompt' className='Workflow_Text' rows={5} value={draft.prompt} onChange={(event) => onChange({ prompt: event.target.value })} />
      </Field>
      <Field label={t('settings.docs')} hint={t('settings.docsHint')}>
        <Docs_Picker docs={options.docs} selected={draft.docIds} onChange={(docIds) => onChange({ docIds })} />
      </Field>
      <Field label={t('settings.maxParallel')} hint={t('settings.maxParallelHint')} id='workflow-parallel'>
        <Global_Input id='workflow-parallel' type='number' min='1' max='10' value={draft.maxParallel} onChange={(event) => onChange({ maxParallel: event.target.value })} />
      </Field>
      <Field label={t('settings.maxSendsPerDay')} hint={t('settings.maxSendsPerDayHint')} id='workflow-max-sends'>
        <Global_Input id='workflow-max-sends' type='number' min='0' value={draft.maxSendsPerDay} placeholder='30' onChange={(event) => onChange({ maxSendsPerDay: event.target.value })} />
      </Field>
      <Field label={t('settings.maxTokensPerDay')} hint={t('settings.maxTokensPerDayHint')} id='workflow-max-tokens'>
        <Global_Input id='workflow-max-tokens' type='number' min='0' value={draft.maxTokensPerDay} onChange={(event) => onChange({ maxTokensPerDay: event.target.value })} />
      </Field>
      <div className='Workflow_Field'>
        <span className='Workflow_Field_label'>{t('settings.quiet')}</span>
        <div className='Workflow_Row'>
          <Field label={t('settings.quietFrom')} id='workflow-quiet-from'>
            <Global_Input id='workflow-quiet-from' type='time' value={draft.quietFrom} onChange={(event) => onChange({ quietFrom: event.target.value })} />
          </Field>
          <Field label={t('settings.quietTo')} id='workflow-quiet-to'>
            <Global_Input id='workflow-quiet-to' type='time' value={draft.quietTo} onChange={(event) => onChange({ quietTo: event.target.value })} />
          </Field>
        </div>
        <span className='Workflow_Field_hint'>{t('settings.quietHint')}</span>
        {quietIncomplete(draft) && <span className='Workflow_Field_hint error' role='alert'>{t('settings.quietIncomplete')}</span>}
      </div>
      <Field label={t('settings.retentionDays')} hint={t('settings.retentionDaysHint')} id='workflow-retention'>
        <Global_Input id='workflow-retention' type='number' min='1' max='365' value={draft.retentionDays} placeholder='30' onChange={(event) => onChange({ retentionDays: event.target.value })} />
      </Field>
      <div className='Workflow_Field'>
        <span className='Workflow_Field_label'>{t('settings.onError')}</span>
        <Check_Field id='workflow-on-error-notify' label={t('settings.onErrorNotify')} checked={draft.onErrorNotify} onChange={(onErrorNotify) => onChange({ onErrorNotify })} />
        <Field label={t('settings.onErrorWorkflow')} hint={t('settings.onErrorWorkflowHint')}>
          <Global_Dropdown
            value={draft.onErrorWorkflowId}
            onChange={(onErrorWorkflowId) => onChange({ onErrorWorkflowId })}
            options={[{ value: '', label: t('settings.onErrorNone') }, ...options.workflows.map((item) => ({ value: item.id, label: item.name }))]}
          />
        </Field>
      </div>
      <button type='button' className='Workflow_Ghost' onClick={onDuplicate}>{t('settings.duplicate')}</button>
      {confirming ? (
        <div className='Workflow_Confirm'>
          <span>{t('settings.confirmDelete')}</span>
          <div>
            <button type='button' className='Workflow_Danger' onClick={onDelete}>{t('actions.confirmDelete')}</button>
            <button type='button' className='Workflow_Ghost' onClick={() => setConfirming(false)}>{t('actions.cancel')}</button>
          </div>
        </div>
      ) : (
        <button type='button' className='Workflow_Danger' onClick={() => setConfirming(true)}>{t('settings.delete')}</button>
      )}
    </div>
  );
};

export default Workflow_Settings;
