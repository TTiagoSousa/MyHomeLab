import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkflowNode, WorkflowRunDetail, WorkflowStepStatus } from '../../../Hooks/Workflows/workflowTypes';
import Workflow_Canvas, { type Edge_State } from './Workflow_Canvas';
import { portLabel } from './nodeCatalog';
import { formatDateTime, formatDuration } from './workflowFormat';
import { dateLocale } from '../../../i18n';

interface Run_View_Props {
  run: WorkflowRunDetail;
  subtitle: (node: WorkflowNode) => string;
  agentOf: (node: WorkflowNode) => { color?: number; name?: string };
  onCancel: () => void;
  onResume: () => void;
  onRetry: () => void;
  onRerun: () => void;
  onUseData: () => void;
  onOpenRun: (runId: string, workflowId?: string) => void;
}

type Node_Status = WorkflowStepStatus | 'PENDING' | 'PARENT';

const OPEN = ['QUEUED', 'RUNNING', 'WAITING'];

const time = (value: string) => new Date(value).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const latestSteps = (run: WorkflowRunDetail) => {
  const latest = new Map<string, WorkflowRunDetail['steps'][number]>();
  for (const step of run.steps) latest.set(step.nodeId, step);
  return latest;
};

const Run_View = ({ run, subtitle, agentOf, onCancel, onResume, onRetry, onRerun, onUseData, onOpenRun }: Run_View_Props) => {
  const { t } = useTranslation('workflows');
  const [picked, setPicked] = useState<string | null>(null);
  const latest = latestSteps(run);
  const open = OPEN.includes(run.status);
  const active = [...run.steps].reverse().find((step) => step.status === 'RUNNING' || step.status === 'WAITING');
  const selected = picked ?? active?.nodeId ?? run.steps[run.steps.length - 1]?.nodeId ?? null;

  const seeded = new Set(Object.keys(run.seed ?? {}));
  const children = run.children ?? [];
  const isLoop = run.trigger === 'forEach';
  const statuses: Record<string, Node_Status> = {};
  for (const node of run.graph.nodes) {
    const step = latest.get(node.id);
    statuses[node.id] = step ? step.status : seeded.has(node.id) ? 'PARENT' : open ? 'PENDING' : 'SKIPPED';
  }

  const loopStarted = (nodeId: string) => {
    const step = latest.get(nodeId);
    return Boolean(step && (step.status === 'DONE' || step.status === 'WAITING') && Number(step.output?.count) > 0);
  };

  const edgeStates: Record<string, Edge_State> = {};
  for (const edge of run.graph.edges) {
    const from = latest.get(edge.from);
    const to = latest.get(edge.to);
    if (seeded.has(edge.from)) edgeStates[edge.id] = to || seeded.has(edge.to) ? 'done' : 'skip';
    else if (edge.port === 'item' && from) edgeStates[edge.id] = loopStarted(edge.from) ? (from.status === 'WAITING' ? 'live' : 'done') : 'skip';
    else if (from?.status === 'DONE' && (from.port ?? 'out') === edge.port && to) edgeStates[edge.id] = to.status === 'RUNNING' ? 'live' : 'done';
    else if (from?.status === 'FAILED' && edge.port === 'erro' && to) edgeStates[edge.id] = 'done';
    else if (from && from.status !== 'RUNNING' && from.status !== 'WAITING') edgeStates[edge.id] = 'skip';
  }

  const step = selected ? latest.get(selected) : undefined;
  const node = run.graph.nodes.find((item) => item.id === selected);

  return (
    <div className='Workflow_Run'>
      <div className='Workflow_Run_Head'>
        <span className={`Workflow_Status ${run.status.toLowerCase()}`}>
          {open && <span className='Workflow_Live_Dot' />}
          {t(`runStatus.${run.status}`)}
        </span>
        <span className='Workflow_Mono'>{formatDateTime(run.startedAt)}</span>
        <span className='Workflow_Muted'>{formatDuration(run.startedAt, run.finishedAt)}</span>
        {run.tokensIn + run.tokensOut > 0 && <span className='Workflow_Muted'>{t('run.tokens', { count: run.tokensIn + run.tokensOut })}</span>}
        <span className='Workflow_Muted'>{t(`triggerKind.${run.trigger}`, { defaultValue: run.trigger })}</span>
        {open && <span className='Workflow_Muted'>{t('run.live')}</span>}
        {run.parentRunId && (
          <button type='button' className='Workflow_Link' onClick={() => onOpenRun(run.parentRunId!)}>
            {t('run.parent')}
          </button>
        )}
        <span className='Workflow_Grow' />
        {(run.steps.some((item) => item.status === 'DONE') || seeded.size > 0) && (
          <button type='button' className='Workflow_Ghost' onClick={onUseData} title={t('run.useDataHint')}>
            {t('run.useData')}
          </button>
        )}
        {run.status === 'FAILED' && !isLoop && (
          <button type='button' className='Workflow_Ghost' onClick={onRetry}>{t('run.retry')}</button>
        )}
        {!open && !isLoop && (
          <button type='button' className='Workflow_Ghost' onClick={onRerun}>{t('run.rerun')}</button>
        )}
        {run.status === 'WAITING' && run.waitUntil && (
          <button type='button' className='Workflow_Ghost' onClick={onResume}>{t('run.resume')}</button>
        )}
        {run.status === 'WAITING' && !run.waitUntil && <span className='Workflow_Muted'>{t('run.waitingChildren')}</span>}
        {open && (
          <button type='button' className='Workflow_Ghost danger' onClick={onCancel}>{t('run.cancel')}</button>
        )}
      </div>
      {run.error && <p className='Workflow_Run_Error'>{run.error}</p>}
      <div className='Workflow_Run_Canvas'>
        <Workflow_Canvas
          nodes={run.graph.nodes}
          edges={run.graph.edges}
          readOnly
          selectedId={selected}
          onSelect={setPicked}
          subtitle={subtitle}
          agentOf={agentOf}
          statuses={statuses}
          edgeStates={edgeStates}
        />
      </div>
      <div className='Workflow_Run_Bottom'>
        <div className='Workflow_Run_Pane'>
          <span className='Workflow_Field_label'>{t('run.log')}</span>
          <ol className='Workflow_Timeline'>
            {run.steps.map((item) => (
              <li key={item.id} className={item.status.toLowerCase()}>
                <button type='button' onClick={() => setPicked(item.nodeId)} aria-current={item.nodeId === selected}>
                  <span className='Workflow_Mono'>{time(item.startedAt)}</span>
                  <span className='dot' />
                  <span>
                    <b>{item.nodeName}</b>
                    {item.port && item.port !== 'out' && <em> → {portLabel(run.graph.nodes.find((entry) => entry.id === item.nodeId) ?? { type: 'if', config: {} }, item.port, t)}</em>}
                    {item.status === 'RUNNING' && <> · {t('run.workingFor', { time: formatDuration(item.startedAt, null) })}</>}
                    {item.summary && item.status !== 'RUNNING' && <> · {item.summary}</>}
                    {item.waitUntil && item.status === 'WAITING' && <> · {t('run.until', { date: formatDateTime(item.waitUntil) })}</>}
                  </span>
                </button>
              </li>
            ))}
            {run.status === 'QUEUED' && <li className='queued'><span className='Workflow_Muted'>{t('run.queued')}</span></li>}
          </ol>
          {children.length > 0 && (
            <div className='Workflow_Run_Children'>
              <span className='Workflow_Field_label'>{t('run.children', { count: children.length })}</span>
              <ul className='Workflow_Runs_List'>
                {children.map((child) => (
                  <li key={child.id}>
                    <button type='button' onClick={() => onOpenRun(child.id, child.workflowId)}>
                      <span className={`Workflow_Status ${child.status.toLowerCase()}`}>{t(`runStatus.${child.status}`)}</span>
                      <span className='Workflow_Runs_Text'>
                        <span className='Workflow_Muted'>
                          {child.trigger === 'forEach' ? t('run.loop', { index: (child.index ?? 0) + 1, item: child.itemPreview ?? '' }) : t('run.called', { name: child.workflow.name })}
                          {child.status === 'FAILED' && child.error ? ` · ${child.error}` : ''}
                        </span>
                      </span>
                      <span className='Workflow_Mono Workflow_Runs_When'>{formatDuration(child.startedAt, child.finishedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className='Workflow_Run_Pane Workflow_Inspector'>
          {!step && node && seeded.has(node.id) ? (
            <>
              <span className='Workflow_Field_label'>{t('run.inspector', { name: node.name })}</span>
              <span className='Workflow_Muted'>
                <span className='Workflow_Status parent'>{t('stepStatus.PARENT')}</span> {t('run.fromParent')}
              </span>
              <pre>{JSON.stringify(run.seed?.[node.id] ?? {}, null, 2)}</pre>
            </>
          ) : step && node ? (
            <>
              <span className='Workflow_Field_label'>{t('run.inspector', { name: node.name })}</span>
              <span className='Workflow_Muted'>
                <span className={`Workflow_Status ${step.status.toLowerCase()}`}>{t(`stepStatus.${step.status}`)}</span>{' '}
                {formatDuration(step.startedAt, step.finishedAt)}
                {step.attempt > 1 && <> · {t('run.attempt', { count: step.attempt })}</>}
              </span>
              {step.error && <p className='Workflow_Run_Error'>{step.error}</p>}
              {(step.logs?.length ?? 0) > 0 && (
                <ul className='Workflow_Logs'>
                  {step.logs!.map((log) => (
                    <li key={log.id} className={log.kind.toLowerCase()}>
                      <span className='Workflow_Mono'>{time(log.createdAt)}</span>
                      <span>{log.text}</span>
                    </li>
                  ))}
                </ul>
              )}
              {step.status === 'RUNNING' && !step.logs?.length && <p className='Workflow_Muted'>{t('run.working')}</p>}
              {step.output && <pre>{JSON.stringify(step.output, null, 2)}</pre>}
            </>
          ) : (
            <p className='Workflow_Muted'>{t('run.pickNode')}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Run_View;
