import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Run_With_Data_Props {
  busy: boolean;
  submitLabel: string;
  onSubmit: (data: Record<string, unknown>) => void;
  onCancel: () => void;
}

const parseData = (text: string): Record<string, unknown> | null => {
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const Run_With_Data = ({ busy, submitLabel, onSubmit, onCancel }: Run_With_Data_Props) => {
  const { t } = useTranslation('workflows');
  const [text, setText] = useState('{\n  \n}');
  const data = parseData(text);

  return (
    <div className='Workflow_Run_Data' role='dialog' aria-label={t('runData.title')}>
      <label className='Workflow_Field_label' htmlFor='workflow-run-data'>
        {t('runData.title')}
      </label>
      <textarea id='workflow-run-data' className='Workflow_Text Workflow_Mono' rows={5} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
      <span className={`Workflow_Field_hint${data ? '' : ' error'}`}>{data ? t('runData.hint', { data: '{{quando.data}}', field: '{{quando.…}}' }) : t('runData.invalid')}</span>
      <div className='Workflow_Run_Data_Actions'>
        <button type='button' className='Workflow_Solid small' onClick={() => data && onSubmit(data)} disabled={!data || busy}>
          {submitLabel}
        </button>
        <button type='button' className='Workflow_Ghost small' onClick={onCancel}>
          {t('actions.cancel')}
        </button>
      </div>
    </div>
  );
};

export default Run_With_Data;
