import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkflowEdge, WorkflowNode, WorkflowTestResult } from '../../../Hooks/Workflows/workflowTypes';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';
import * as Icon from '../../../Imports/icons';
import Node_Icon from './Node_Icon';
import Node_Params from './Node_Params';
import { isWriteNode, nodeOutputs, portLabel } from './nodeCatalog';

interface Node_Editor_Props {
  node: WorkflowNode;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  outputs: Record<string, Record<string, unknown>>;
  test?: WorkflowTestResult;
  testError?: string;
  testing: boolean;
  options: Workflow_Options;
  workflowAgent: string | null;
  problems: string[];
  agentOf: (node: WorkflowNode) => { color?: number; name?: string };
  onChange: (node: WorkflowNode) => void;
  onTest: (dryRun: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const preview = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return `[${value.length}]`;
  if (typeof value === 'object') return '{…}';
  return String(value).replace(/\s+/g, ' ').slice(0, 80);
};

const ancestorsOf = (nodeId: string, nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
  const found: string[] = [];
  const queue = [nodeId];
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of edges.filter((item) => item.to === current)) {
      if (found.includes(edge.from)) continue;
      found.push(edge.from);
      queue.push(edge.from);
    }
  }
  return found.map((id) => nodes.find((node) => node.id === id)).filter((node): node is WorkflowNode => Boolean(node));
};

const Node_Editor = ({
  node,
  nodes,
  edges,
  outputs,
  test,
  testError,
  testing,
  options,
  workflowAgent,
  problems,
  agentOf,
  onChange,
  onTest,
  onDuplicate,
  onDelete,
  onClose,
}: Node_Editor_Props) => {
  const { t } = useTranslation('workflows');
  const [confirmingReal, setConfirmingReal] = useState(false);
  const ancestors = ancestorsOf(node.id, nodes, edges);
  const sources = ancestors.map((item) => ({ id: item.id, name: item.name, outputs: nodeOutputs(item) }));
  const emailSources = ancestors.flatMap((item) => {
    if (item.type === 'trigger' && item.config.mode === 'gmail') {
      return [{ token: item.config.batch === true ? `{{${item.id}.emails}}` : `{{${item.id}.email}}`, label: t('panel.gmail.triggerEmail') }];
    }
    if ((item.type === 'gmail' && item.config.operation === 'message.getMany') || item.type === 'filter') {
      return [{ token: `{{${item.id}.${item.type === 'filter' ? 'items' : 'emails'}}}`, label: t('panel.gmail.emailsOf', { name: item.name }) }];
    }
    if (item.type === 'forEach') return [{ token: `{{${item.id}.item}}`, label: t('panel.gmail.itemOf', { name: item.name }) }];
    return [];
  });
  const agent = agentOf(node);
  const result = test?.output ?? outputs[node.id];
  const writes = isWriteNode(node);

  const runTest = (dryRun: boolean) => {
    setConfirmingReal(false);
    onTest(dryRun);
  };

  return (
    <div className='Node_Editor' role='dialog' aria-label={node.name}>
      <header className='Node_Editor_Head'>
        <Node_Icon node={node} agentColor={agent.color} agentName={agent.name} />
        <input className='Node_Editor_Name' value={node.name} maxLength={80} onChange={(event) => onChange({ ...node, name: event.target.value })} aria-label={t('panel.name')} />
        <span className='Workflow_Panel_Id'>{node.id}</span>
        <span className='Workflow_Grow' />
        {node.type !== 'trigger' && (
          <>
            <button type='button' className='Workflow_Ghost' onClick={onDuplicate} title={t('shortcuts.duplicate')}>
              {t('panel.duplicateNode')}
            </button>
            <button type='button' className='Workflow_Ghost danger' onClick={onDelete}>
              {t('panel.deleteNode')}
            </button>
          </>
        )}
        <button type='button' className='Workflow_Drawer_close' onClick={onClose} aria-label={t('actions.close')}>
          <Icon.Close />
        </button>
      </header>
      {problems.length > 0 && (
        <div className='Workflow_Warning Node_Editor_Problems' role='status'>
          <b>{t('problems.title')}</b>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      <div className='Node_Editor_Body'>
        <section className='Node_Editor_Column input'>
          <span className='Workflow_Field_label'>{t('ndv.input')}</span>
          {ancestors.length === 0 ? (
            <p className='Workflow_Note'>{t('ndv.noInput')}</p>
          ) : (
            <>
              <p className='Workflow_Panel_Hint'>{t('ndv.dragHint')}</p>
              {ancestors.map((item) => {
                const data = outputs[item.id];
                const source = agentOf(item);
                return (
                  <div key={item.id} className='Node_Editor_Source'>
                    <span className='Node_Editor_Source_name'>
                      <Node_Icon node={item} agentColor={source.color} agentName={source.name} />
                      {item.name}
                    </span>
                    <ul>
                      {(data ? Object.keys(data) : nodeOutputs(item)).map((key) => (
                        <li key={key}>
                          <span
                            className='Workflow_Token'
                            draggable
                            onDragStart={(event) => event.dataTransfer.setData('text/plain', `{{${item.id}.${key}}}`)}
                            title={`{{${item.id}.${key}}}`}
                          >
                            {key}
                          </span>
                          <span className='Node_Editor_Value'>{data ? preview(data[key]) : t('ndv.noSample')}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </>
          )}
        </section>
        <section className='Node_Editor_Column params'>
          <span className='Workflow_Field_label'>{t('ndv.params')}</span>
          <Node_Params node={node} sources={sources} emailSources={emailSources} options={options} workflowAgent={workflowAgent} onChange={onChange} />
        </section>
        <section className='Node_Editor_Column output'>
          <div className='Node_Editor_Output_Head'>
            <span className='Workflow_Field_label'>{t('ndv.output')}</span>
            <div className='Node_Editor_Test_Buttons'>
              {writes && !confirmingReal && (
                <button type='button' className='Workflow_Ghost small' onClick={() => setConfirmingReal(true)} disabled={testing}>
                  {t('ndv.real')}
                </button>
              )}
              <button type='button' className='Workflow_Solid small' onClick={() => runTest(true)} disabled={testing}>
                {testing ? t('ndv.testing') : writes ? t('ndv.simulate') : t('ndv.test')}
              </button>
            </div>
          </div>
          {writes && !confirmingReal && <p className='Workflow_Field_hint'>{t('ndv.simulateHint')}</p>}
          {confirmingReal && (
            <div className='Workflow_Confirm'>
              <span>{t('ndv.writeWarning')}</span>
              <div>
                <button type='button' className='Workflow_Danger' onClick={() => runTest(false)} disabled={testing}>
                  {t('ndv.confirmReal')}
                </button>
                <button type='button' className='Workflow_Ghost' onClick={() => setConfirmingReal(false)}>
                  {t('actions.cancel')}
                </button>
              </div>
            </div>
          )}
          {testError && <p className='Workflow_Run_Error'>{testError}</p>}
          {test?.dryRun && <p className='Workflow_Simulation'>{t('ndv.dryRun')}</p>}
          {test && (
            <p className='Workflow_Muted'>
              {test.summary}
              {test.port !== 'out' && <> · {t('ndv.goes', { port: portLabel(node, test.port, t) })}</>}
            </p>
          )}
          {result ? <pre className={test?.dryRun ? 'simulated' : ''}>{JSON.stringify(result, null, 2)}</pre> : <p className='Workflow_Note'>{t('ndv.noOutput')}</p>}
          {!test && result && <p className='Workflow_Field_hint'>{t('ndv.fromLastRun')}</p>}
        </section>
      </div>
    </div>
  );
};

export default Node_Editor;
