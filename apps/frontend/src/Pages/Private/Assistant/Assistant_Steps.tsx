import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Chat_Step } from '../../../Hooks/Assistant/chatStepTypes';
import type { ChatApproval } from '../../../Hooks/Assistant/chatApprovalTypes';
import Chat_Approval_Card from './Chat_Approval_Card';

interface Approval_Actions {
  approvals: ChatApproval[];
  busyId: string | null;
  onApprove: (id: string) => void;
  onApproveAlways: (id: string) => void;
  onReject: (id: string) => void;
}

interface Assistant_Steps_Props {
  steps: Chat_Step[];
  live?: boolean;
  actions?: Approval_Actions;
}

const PREVIEW_LINES = 3;
const OPEN_KEY = 'assistantStepsOpen';

const isWaiting = (step: Chat_Step) => step.status === 'waiting';

const shownSteps = (steps: Chat_Step[], open: boolean, live: boolean) => {
  if (open) return steps;
  const last = live ? steps[steps.length - 1] : undefined;
  return steps.filter((step) => step === last || isWaiting(step));
};

const Step_Output = ({ output }: { output: string }) => {
  const { t } = useTranslation('assistant');
  const lines = output.replace(/\s+$/, '').split('\n');
  if (lines.length <= PREVIEW_LINES) return <pre className='Assistant_Step_output'>{lines.join('\n')}</pre>;
  return (
    <details className='Assistant_Step_more'>
      <summary>
        <pre className='Assistant_Step_output'>{lines.slice(0, PREVIEW_LINES).join('\n')}</pre>
        <span>{t('steps.moreLines', { count: lines.length - PREVIEW_LINES })}</span>
      </summary>
      <pre className='Assistant_Step_output'>{lines.slice(PREVIEW_LINES).join('\n')}</pre>
    </details>
  );
};

const Assistant_Steps = ({ steps, live = false, actions }: Assistant_Steps_Props) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === '1');
  if (!steps.length) return null;

  const toolName = (name: string) => t(`workflow.toolNames.${name}`, { defaultValue: name });
  const visible = shownSteps(steps, open, live);

  const toggle = () => {
    localStorage.setItem(OPEN_KEY, open ? '0' : '1');
    setOpen(!open);
  };

  return (
    <div className='Assistant_Steps_wrap'>
      <button type='button' className='Assistant_Steps_toggle' aria-expanded={open} onClick={toggle}>
        <span className='Assistant_Steps_chevron' aria-hidden='true'>{open ? '▾' : '▸'}</span>
        {open ? t('steps.hide', { count: steps.length }) : t('steps.show', { count: steps.length })}
      </button>
      {visible.length > 0 && (
        <ol className={`Assistant_Steps${live ? ' live' : ''}`}>
          {visible.map((step) => {
            if (step.kind === 'text') {
              return (
                <li key={step.id} className='Assistant_Step text'>
                  <span className='Assistant_Step_dot' aria-hidden='true' />
                  <p className='Assistant_Step_text'>{step.text}</p>
                </li>
              );
            }
            const status = step.status ?? 'done';
            const approval = step.approvalId ? actions?.approvals.find((item) => item.id === step.approvalId) : undefined;
            return (
              <li key={step.id} className={`Assistant_Step tool ${status}${step.depth > 0 ? ' nested' : ''}`}>
                <span className='Assistant_Step_dot' aria-hidden='true' />
                <div className='Assistant_Step_body'>
                  <div className='Assistant_Step_head'>
                    {step.depth > 0 && <span className='Assistant_Step_agent'>{step.agent}</span>}
                    <span className='Assistant_Step_tool' title={step.label}>{toolName(step.tool ?? '')}</span>
                    {step.input && <code className='Assistant_Step_input'>{step.input}</code>}
                    {status !== 'done' && <span className={`Assistant_Step_status ${status}`}>{t(`steps.status.${status}`)}</span>}
                  </div>
                  {step.output && <Step_Output output={step.output} />}
                  {approval && approval.status === 'PENDING' && actions && (
                    <div className='Assistant_Step_card'>
                      <Chat_Approval_Card
                        approval={approval}
                        busy={actions.busyId === approval.id}
                        onApprove={() => actions.onApprove(approval.id)}
                        onApproveAlways={() => actions.onApproveAlways(approval.id)}
                        onReject={() => actions.onReject(approval.id)}
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

export default Assistant_Steps;
