import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { Check_Field, Docs_Picker, Field } from './Workflow_Fields';
import { quietIncomplete, type Workflow_Draft } from './workflowDraft';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';
import { useWorkflowTags } from '../../../Hooks/Workflows/useWorkflowTags';
import Tag_Icon from '../../../Components/Tag_Icon/Tag_Icon';
import Workflow_Tags_Modal from '../../../Components/Modals/Workflow_Tags_Modal/Workflow_Tags_Modal';
import { Chevron } from '../../../Imports/icons';

const CLOSED_SECTIONS_KEY = 'workflowSettingsClosed';

const readClosedSections = (): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(CLOSED_SECTIONS_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

interface Settings_Section_Props {
  id: string;
  title: string;
  closed: boolean;
  onToggle: (id: string) => void;
  children: ReactNode;
}

const Settings_Section = ({ id, title, closed, onToggle, children }: Settings_Section_Props) => (
  <section className={`Workflow_Section${closed ? ' closed' : ''}`}>
    <button type='button' className='Workflow_Section_Head' aria-expanded={!closed} aria-controls={`workflow-section-${id}`} onClick={() => onToggle(id)}>
      <Chevron />
      <span>{title}</span>
    </button>
    {!closed && (
      <div className='Workflow_Section_Body' id={`workflow-section-${id}`}>
        {children}
      </div>
    )}
  </section>
);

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
  const [managingTags, setManagingTags] = useState(false);
  const [closedSections, setClosedSections] = useState<string[]>(readClosedSections);
  const { tags, saving: savingTag, saveTag, deleteTag } = useWorkflowTags();

  const toggleSection = (id: string) => {
    const next = closedSections.includes(id) ? closedSections.filter((item) => item !== id) : [...closedSections, id];
    setClosedSections(next);
    localStorage.setItem(CLOSED_SECTIONS_KEY, JSON.stringify(next));
  };

  const sectionProps = (id: string) => ({ id, title: t(`settings.sections.${id}`), closed: closedSections.includes(id), onToggle: toggleSection });

  const toggleTag = (id: string) =>
    onChange({ tagIds: draft.tagIds.includes(id) ? draft.tagIds.filter((item) => item !== id) : [...draft.tagIds, id] });

  const removeTag = async (id: string) => {
    const failure = await deleteTag(id);
    if (!failure && draft.tagIds.includes(id)) onChange({ tagIds: draft.tagIds.filter((item) => item !== id) });
    return failure;
  };

  return (
    <div className='Workflow_Panel_Body Workflow_Settings'>
      <p className='Workflow_Panel_Hint'>{t('settings.hint')}</p>

      <Settings_Section {...sectionProps('identity')}>
        <Field label={t('settings.name')} id='workflow-name'>
          <Global_Input id='workflow-name' value={draft.name} maxLength={120} onChange={(event) => onChange({ name: event.target.value })} />
        </Field>
        <Field label={t('settings.description')} id='workflow-description'>
          <textarea id='workflow-description' className='Workflow_Text grow' rows={2} value={draft.description} onChange={(event) => onChange({ description: event.target.value })} />
        </Field>
        <Field label={t('settings.project')}>
          <Global_Dropdown
            value={draft.projectId}
            onChange={(projectId) => onChange({ projectId })}
            options={[{ value: '', label: t('filters.none') }, ...options.projects.map((project) => ({ value: project.id, label: project.name }))]}
          />
        </Field>
        <div className='Workflow_Field'>
          <span className='Workflow_Field_label'>{t('tags.field')}</span>
          <div className='Workflow_Tag_Picker'>
            {tags.map((tag) => (
              <button key={tag.id} type='button' className={draft.tagIds.includes(tag.id) ? 'on' : ''} aria-pressed={draft.tagIds.includes(tag.id)} onClick={() => toggleTag(tag.id)}>
                <Tag_Icon name={tag.icon} size={13} />
                <span>{tag.name}</span>
              </button>
            ))}
            <button type='button' className='Workflow_Tag_Manage' onClick={() => setManagingTags(true)}>
              {t('tags.manage')}
            </button>
          </div>
          <span className='Workflow_Field_hint'>{t('tags.hint')}</span>
        </div>
      </Settings_Section>

      <Settings_Section {...sectionProps('ai')}>
        <Field label={t('settings.agent')} hint={t('settings.agentHint')}>
          <Global_Dropdown
            value={draft.agentKey}
            onChange={(agentKey) => onChange({ agentKey })}
            options={[{ value: '', label: t('settings.noAgent') }, ...options.agents.map((agent) => ({ value: agent.key, label: agent.name }))]}
          />
        </Field>
        <Field label={t('settings.prompt')} hint={t('settings.promptHint')} id='workflow-prompt'>
          <textarea id='workflow-prompt' className='Workflow_Text grow' rows={4} value={draft.prompt} onChange={(event) => onChange({ prompt: event.target.value })} />
        </Field>
        <Field label={t('settings.docs')} hint={t('settings.docsHint')}>
          <Docs_Picker docs={options.docs} selected={draft.docIds} onChange={(docIds) => onChange({ docIds })} />
        </Field>
        <Field label={t('settings.maxTokensPerDay')} hint={t('settings.maxTokensPerDayHint')} id='workflow-max-tokens'>
          <Global_Input id='workflow-max-tokens' type='number' min='0' value={draft.maxTokensPerDay} onChange={(event) => onChange({ maxTokensPerDay: event.target.value })} />
        </Field>
      </Settings_Section>

      <Settings_Section {...sectionProps('timing')}>
        <div className='Workflow_Row'>
          <Field label={t('settings.maxParallel')} hint={t('settings.maxParallelHint')} id='workflow-parallel'>
            <Global_Input id='workflow-parallel' type='number' min='1' max='10' value={draft.maxParallel} onChange={(event) => onChange({ maxParallel: event.target.value })} />
          </Field>
          <div className='Workflow_Field'>
            <span className='Workflow_Field_label'>{t('settings.quiet')}</span>
            <div className='Workflow_Quiet'>
              <Global_Input id='workflow-quiet-from' type='time' ariaLabel={t('settings.quietFrom')} value={draft.quietFrom} onChange={(event) => onChange({ quietFrom: event.target.value })} />
              <span aria-hidden='true'>–</span>
              <Global_Input id='workflow-quiet-to' type='time' ariaLabel={t('settings.quietTo')} value={draft.quietTo} onChange={(event) => onChange({ quietTo: event.target.value })} />
            </div>
            <span className='Workflow_Field_hint'>{t('settings.quietHint')}</span>
          </div>
        </div>
        {quietIncomplete(draft) && <span className='Workflow_Field_hint error' role='alert'>{t('settings.quietIncomplete')}</span>}
        <Check_Field id='workflow-serial' label={t('settings.serial')} hint={t('settings.serialHint')} checked={draft.serial} onChange={(serial) => onChange({ serial })} />
      </Settings_Section>

      <Settings_Section {...sectionProps('limits')}>
        <div className='Workflow_Row'>
          <Field label={t('settings.maxSendsPerDay')} hint={t('settings.maxSendsPerDayHint')} id='workflow-max-sends'>
            <Global_Input id='workflow-max-sends' type='number' min='0' value={draft.maxSendsPerDay} placeholder='30' onChange={(event) => onChange({ maxSendsPerDay: event.target.value })} />
          </Field>
          <Field label={t('settings.retentionDays')} hint={t('settings.retentionDaysHint')} id='workflow-retention'>
            <Global_Input id='workflow-retention' type='number' min='1' max='365' value={draft.retentionDays} placeholder='30' onChange={(event) => onChange({ retentionDays: event.target.value })} />
          </Field>
        </div>
      </Settings_Section>

      <Settings_Section {...sectionProps('onError')}>
        <Check_Field id='workflow-on-error-notify' label={t('settings.onErrorNotify')} checked={draft.onErrorNotify} onChange={(onErrorNotify) => onChange({ onErrorNotify })} />
        <Field label={t('settings.onErrorWorkflow')} hint={t('settings.onErrorWorkflowHint')}>
          <Global_Dropdown
            value={draft.onErrorWorkflowId}
            onChange={(onErrorWorkflowId) => onChange({ onErrorWorkflowId })}
            options={[{ value: '', label: t('settings.onErrorNone') }, ...options.workflows.map((item) => ({ value: item.id, label: item.name }))]}
          />
        </Field>
      </Settings_Section>

      {managingTags && <Workflow_Tags_Modal tags={tags} saving={savingTag} onSave={saveTag} onDelete={removeTag} onClose={() => setManagingTags(false)} />}

      <footer className='Workflow_Settings_Footer'>
        {confirming ? (
          <div className='Workflow_Confirm'>
            <span>{t('settings.confirmDelete')}</span>
            <div>
              <button type='button' className='Workflow_Danger' onClick={onDelete}>{t('actions.confirmDelete')}</button>
              <button type='button' className='Workflow_Ghost' onClick={() => setConfirming(false)}>{t('actions.cancel')}</button>
            </div>
          </div>
        ) : (
          <>
            <button type='button' className='Workflow_Ghost' onClick={onDuplicate}>{t('settings.duplicate')}</button>
            <button type='button' className='Workflow_Danger' onClick={() => setConfirming(true)}>{t('settings.delete')}</button>
          </>
        )}
      </footer>
    </div>
  );
};

export default Workflow_Settings;
