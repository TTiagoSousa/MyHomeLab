import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { WorkflowEdge, WorkflowNode, WorkflowRunDetail, WorkflowTestResult } from './workflowTypes';

type Outputs = Record<string, Record<string, unknown>>;

const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([item]) => item !== key));

export const useWorkflowTesting = (id?: string) => {
  const [samples, setSamples] = useState<Outputs>({});
  const [tests, setTests] = useState<Record<string, WorkflowTestResult>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fetchSamples = async () => {
    if (!id) return;
    try {
      const response = await http.get(End_Points.Workflow_Samples_Endpoint(id), { withCredentials: true });
      setSamples(response.data);
    } catch {
      setSamples({});
    }
  };

  useEffect(() => {
    fetchSamples();
  }, [id]);

  const outputs: Outputs = { ...samples, ...Object.fromEntries(Object.entries(tests).map(([nodeId, result]) => [nodeId, result.output])) };

  const testNode = async (nodeId: string, nodes: WorkflowNode[], edges: WorkflowEdge[], dryRun = true) => {
    if (!id) return;
    setTesting((current) => ({ ...current, [nodeId]: true }));
    setErrors((current) => without(current, nodeId));
    try {
      const inputs = Object.fromEntries(Object.entries(tests).map(([key, result]) => [key, result.output]));
      const response = await http.post(End_Points.Workflow_Test_Node_Endpoint(id), { nodeId, nodes, edges, inputs, dryRun }, { withCredentials: true });
      setTests((current) => ({ ...current, [nodeId]: response.data }));
    } catch (error: any) {
      setErrors((current) => ({ ...current, [nodeId]: workflowErrorMessage(error) }));
    } finally {
      setTesting((current) => without(current, nodeId));
    }
  };

  const forgetTest = (nodeId: string) => {
    setTests((current) => (current[nodeId] ? without(current, nodeId) : current));
    setErrors((current) => (current[nodeId] ? without(current, nodeId) : current));
  };

  const useRun = (run: WorkflowRunDetail) => {
    const loaded: Record<string, WorkflowTestResult> = {};
    for (const step of run.steps) {
      if (step.status !== 'DONE') continue;
      loaded[step.nodeId] = { output: step.output ?? {}, port: step.port ?? 'out', summary: step.summary ?? '', tokens: step.tokensIn + step.tokensOut };
    }
    setTests(loaded);
    setErrors({});
  };

  return { outputs, tests, testing, errors, testNode, forgetTest, useRun, fetchSamples };
};
