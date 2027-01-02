import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useWorkflow } from '../../../Hooks/Workflows/useWorkflow';
import { useWorkflowRuns } from '../../../Hooks/Workflows/useWorkflowRuns';
import { useWorkflowRun } from '../../../Hooks/Workflows/useWorkflowRun';
import { useWorkflowTesting } from '../../../Hooks/Workflows/useWorkflowTesting';
import { useWorkflowOptions } from '../../../Hooks/Workflows/useWorkflowOptions';
import { useWorkflows } from '../../../Hooks/Workflows/useWorkflows';
import { useAlert } from '../../../Contexts/Alert_Context';
import type { Workflow as Workflow_Data, WorkflowEdge, WorkflowNode, WorkflowStepStatus } from '../../../Hooks/Workflows/workflowTypes';
import Workflow_Canvas from './Workflow_Canvas';
import Workflow_Settings from './Workflow_Settings';
import Node_Picker from './Node_Picker';
import Node_Editor from './Node_Editor';
import Run_View from './Run_View';
import Runs_List, { Runs_Filter_Bar } from './Runs_List';
import Workflow_Versions from './Workflow_Versions';
import Run_With_Data from './Run_With_Data';
import { exportWorkflow, readWorkflowFile } from './workflowTransfer';
import { draftFrom, draftPayload, emptyDraft, type Workflow_Draft } from './workflowDraft';
import {
  ERROR_PORT,
  caseEntries,
  configList,
  configString,
  gmailOperation,
  isWarning,
  namedValues,
  nextNodeId,
  nodePorts,
  knownIds,
  nodeProblems,
  problemsContext,
  withConfigPorts,
  withNodePorts,
  type Picker_Entry,
} from './nodeCatalog';
import { RUN_FILTERS, formatDateTime, triggerLabel } from './workflowFormat';
import * as Icon from '../../../Imports/icons';
import { mediaAppName } from './mediaAppCatalog';
import './Workflows.scss';

const WORKFLOWS_PATH = '/MyHomeLab/Workflows';
const NEW_NODE_GAP = 280;
const NODE_SPAN_X = 240;
const NODE_SPAN_Y = 100;
const NODE_STEP_Y = 120;
const PASTE_OFFSET = 40;
const LAYOUT_COLUMN = 260;
const LAYOUT_ROW = 130;
const HISTORY_LIMIT = 50;
const MERGE_MS = 1000;
const SEARCH_DELAY_MS = 300;
const LIVE_STATUSES = 'QUEUED,RUNNING,WAITING';

interface Graph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const tailNode = (nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
  const tails = nodes.filter((node) => nodePorts(node).length > 0 && !edges.some((edge) => edge.from === node.id && edge.port !== ERROR_PORT));
  return [...tails].sort((first, second) => second.x - first.x)[0] ?? nodes[nodes.length - 1];
};

const freeSpot = (x: number, y: number, nodes: WorkflowNode[]) => {
  let spotY = y;
  while (nodes.some((node) => Math.abs(node.x - x) < NODE_SPAN_X && Math.abs(node.y - spotY) < NODE_SPAN_Y)) spotY += NODE_STEP_Y;
  return { x, y: spotY };
};

const autoLayout = (nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
  const depth = new Map<string, number>();
  const trigger = nodes.find((node) => node.type === 'trigger');
  if (trigger) {
    depth.set(trigger.id, 0);
    const queue = [trigger.id];
    while (queue.length) {
      const current = queue.shift()!;
      for (const edge of edges) {
        if (edge.from !== current || depth.has(edge.to)) continue;
        depth.set(edge.to, (depth.get(current) ?? 0) + 1);
        queue.push(edge.to);
      }
    }
  }
  const lastColumn = Math.max(0, ...depth.values()) + 1;
  const columnOf = (node: WorkflowNode) => depth.get(node.id) ?? lastColumn;
  const columns = new Map<number, string[]>();
  for (const node of [...nodes].sort((first, second) => first.y - second.y)) {
    const column = columnOf(node);
    columns.set(column, [...(columns.get(column) ?? []), node.id]);
  }
  return nodes.map((node) => {
    const members = columns.get(columnOf(node)) ?? [node.id];
    const row = members.indexOf(node.id);
    return { ...node, x: columnOf(node) * LAYOUT_COLUMN, y: Math.round((row - (members.length - 1) / 2) * LAYOUT_ROW) };
  });
};

const Workflow_Editor = ({ workflowId }: { workflowId?: string }) => {
  const { t } = useTranslation('workflows');
  const navigate = useNavigate();
  const { setAlert } = useAlert();
  const [searchParams, setSearchParams] = useSearchParams();
  const { workflow, loading, saving, error, saveWorkflow, runWorkflow, deleteWorkflow, duplicateWorkflow, replaceWorkflow } = useWorkflow(workflowId);
  const allOptions = useWorkflowOptions();
  const options = { ...allOptions, workflows: allOptions.workflows.filter((item) => item.id !== workflowId) };
  const { importWorkflow } = useWorkflows();
  const testing = useWorkflowTesting(workflowId);
  const [draft, setDraft] = useState<Workflow_Draft>(emptyDraft);
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowEdge[]>([]);
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pickerFrom, setPickerFrom] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<'picker' | 'settings' | 'versions' | null>(null);
  const [dataPanel, setDataPanel] = useState<'run' | 'simulate' | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [saveError, setSaveError] = useState('');
  const [runsRefresh, setRunsRefresh] = useState(0);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [past, setPast] = useState<Graph[]>([]);
  const [future, setFuture] = useState<Graph[]>([]);
  const [clipboard, setClipboard] = useState<WorkflowNode | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const changeCount = useRef(0);
  const lastMerge = useRef({ key: '', at: 0 });

  const mode = searchParams.get('mode') === 'runs' ? 'runs' : 'edit';
  const runFilter = searchParams.get('runs') ?? 'all';
  const { runs } = useWorkflowRuns({ workflowId, status: RUN_FILTERS.find((item) => item.key === runFilter)?.status, q: search }, runsRefresh);
  const { runs: liveRuns } = useWorkflowRuns({ workflowId, status: LIVE_STATUSES }, runsRefresh);
  const runId = searchParams.get('run') ?? runs[0]?.id ?? null;
  const { run, error: runError, cancelRun, resumeRun, retryRun, rerunRun } = useWorkflowRun(mode === 'runs' ? runId : null);

  useEffect(() => {
    if (!workflow || dirty) return;
    setDraft(draftFrom(workflow));
    setNodes(withNodePorts(workflow.nodes));
    setEdges(workflow.edges);
  }, [workflow]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const interceptLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTarget(`${link.pathname}${link.search}${link.hash}`);
      setConfirmLeave(true);
    };
    document.addEventListener('click', interceptLink, true);
    return () => document.removeEventListener('click', interceptLink, true);
  }, [dirty]);

  const setParam = (name: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(name, value);
    else next.delete(name);
    setSearchParams(next, { replace: true });
  };

  const openRun = (id: string, otherWorkflowId?: string) => {
    if (otherWorkflowId && otherWorkflowId !== workflowId) {
      navigate(`${WORKFLOWS_PATH}/${otherWorkflowId}?mode=runs&run=${id}`);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set('mode', 'runs');
    next.set('run', id);
    setSearchParams(next, { replace: true });
  };

  const agentFor = (key: string | null | undefined) => options.agents.find((agent) => agent.key === key);

  const updateScope = (config: WorkflowNode['config']) => {
    const provider = configList(config, 'providers')[0] ?? '';
    const parts = configList(config, 'parts');
    const app = provider ? t(`panel.update.providers.${provider}`) : t('panel.update.targets.apps');
    return parts.length ? `${app} · ${parts.map((part) => t(`panel.update.parts.${part}`)).join(', ')}` : app;
  };

  const columnName = (config: WorkflowNode['config']) =>
    options.projects.flatMap((project) => project.states).find((state) => state.id === configString(config, 'stateId'))?.name;

  const updateSubtitle = (config: WorkflowNode['config']) => {
    const operation = configString(config, 'operation') || 'update.next';
    if (operation === 'update.open') return updateScope(config);
    if (operation === 'update.fromColumn' || operation === 'update.hasMore') return columnName(config) ?? t('problems.stateId');
    if (operation === 'update.next' && configString(config, 'target') === 'apps') return updateScope(config);
    if (operation === 'update.next') return t(`panel.update.targets.${configString(config, 'target') === 'apps' ? 'apps' : 'host'}`);
    if (operation === 'update.checks') return configString(config, 'window') ? t('subtitle.window', { window: configString(config, 'window') }) : t('subtitle.anyTime');
    return t('subtitle.waitUpTo', { count: Number(configString(config, 'waitHours')) || (operation === 'update.ask' ? 72 : operation === 'update.install' ? 12 : 24) });
  };

  const subtitle = (node: WorkflowNode) => {
    const config = node.config;
    const accounts = configList(config, 'accountIds');
    const accountsText = accounts.length ? t('subtitle.accounts', { count: accounts.length }) : t('subtitle.allAccounts');
    switch (node.type) {
      case 'trigger':
        if (config.mode === 'column') return columnName(config) ?? t('problems.stateId');
        if (config.mode === 'github') return `${t('panel.trigger.github')} · ${configString(config, 'repo') || t('problems.githubRepo')}`;
        return config.mode === 'gmail' ? `${t('panel.trigger.gmail')} · ${accountsText}` : triggerLabel([node]);
      case 'gmail':
        return `${t(`gmailOps.${gmailOperation(config.operation).op}`)} · ${accountsText}`;
      case 'ai':
        return t(`aiTasks.${configString(config, 'task') || 'text'}`);
      case 'agent':
        return agentFor(configString(config, 'agentKey') || draft.agentKey)?.name ?? t('subtitle.noAgent');
      case 'if':
        return `${configString(config, 'value')} ${t(`panel.if.ops.${configString(config, 'op') || 'equals'}`)} ${configString(config, 'compare')}`.trim();
      case 'filter':
        return `${configString(config, 'field')} ${t(`panel.if.ops.${configString(config, 'op') || 'equals'}`)} ${configString(config, 'compare')}`.trim();
      case 'forEach':
        return configString(config, 'items');
      case 'switch':
        return t('subtitle.cases', { count: caseEntries(config).length });
      case 'stop':
        return t(`panel.stop.${configString(config, 'status') || 'done'}`);
      case 'notify':
        return configString(config, 'action') === 'close' ? t('subtitle.closeNotice', { key: configString(config, 'dedupeKey') }) : configString(config, 'title');
      case 'chat':
        return configString(config, 'title');
      case 'ping':
        return (configString(config, 'mode') || 'server') === 'server' ? (options.servers.find((server) => server.id === configString(config, 'serverId'))?.name ?? t('panel.ping.chooseServer')) : t(`panel.ping.modes.${configString(config, 'mode')}`);
      case 'calendar':
        return t(`panel.calendar.ops.${configString(config, 'operation') || 'event.create'}`);
      case 'todo':
        if (configString(config, 'listMode') === 'name') return configString(config, 'listName') || t('panel.todo.listName');
        return options.todoLists.find((list) => list.id === configString(config, 'listId'))?.name ?? t('panel.todo.chooseList');
      case 'board':
        if (configString(config, 'operation') === 'task.timer') return columnName(config) ? t('subtitle.timerTo', { column: columnName(config) }) : t('problems.stateId');
        if (configString(config, 'operation') === 'task.move') return columnName(config) ? t('subtitle.moveTo', { column: columnName(config) }) : t('problems.stateId');
        return options.projects.find((project) => project.id === configString(config, 'projectId'))?.name ?? t('panel.board.chooseProject');
      case 'wait':
        return `${configString(config, 'amount') || '10'} ${t(`panel.wait.units.${configString(config, 'unit') || 'minutes'}`)}`;
      case 'set':
        return namedValues(config)
          .map((entry) => entry.name)
          .filter(Boolean)
          .join(', ');
      case 'merge':
        return t(`panel.merge.${configString(config, 'mode') || 'all'}`);
      case 'update':
        return updateSubtitle(config);
      case 'homeassistant':
        return t(`haOps.${configString(config, 'operation') || 'states.list'}`);
      case 'opengym':
        return t(`openGymOps.${configString(config, 'operation') || 'profile.get'}`);
      case 'trek':
        return t(`trekOps.${configString(config, 'operation') || 'health.get'}`);
      case 'adguard':
        return t(`adguardOps.${configString(config, 'operation') || 'status.get'}`);
      case 'nextcloud':
        return t(`nextcloudOps.${configString(config, 'operation') || 'status.get'}`);
      case 'forgejo':
        return t(`forgejoOps.${configString(config, 'operation') || 'status.get'}`);
      case 'dispatcharr':
        return t(`dispatcharrOps.${configString(config, 'operation') || 'status.get'}`);
      case 'gametracker':
        return t(`gametrackerOps.${configString(config, 'operation') || 'status.get'}`);
      case 'immich':
        return t(`immichOps.${configString(config, 'operation') || 'status.get'}`);
      case 'stirling':
        return t(`stirlingOps.${configString(config, 'operation') || 'status.get'}`);
      case 'clickhouse':
        return t(`clickhouseOps.${configString(config, 'operation') || 'status.get'}`);
      case 'nginx':
        return t(`nginxOps.${configString(config, 'operation') || 'status.get'}`);
      case 'coolify':
        return t(`coolifyOps.${configString(config, 'operation') || 'status.get'}`);
      case 'pbs':
        return t(`pbsOps.${configString(config, 'operation') || 'status.get'}`);
      case 'frigate':
        return t(`frigateOps.${configString(config, 'operation') || 'status.get'}`);
      case 'jellyfin':
        return t(`jellyfinOps.${configString(config, 'operation') || 'status.get'}`);
      case 'mediaapp':
        return t(`mediaAppOps.${configString(config, 'operation') || 'status.get'}`, { app: mediaAppName(config.app) });
      case 'giteamirror':
        return t(`giteaMirrorOps.${configString(config, 'operation') || 'status.get'}`);
      case 'zigbeedongle':
        return t(`zigbeeDongleOps.${configString(config, 'operation') || 'status.get'}`);
      case 'netbird':
        return t(`netbirdOps.${configString(config, 'operation') || 'status.get'}`);
      case 'github':
        return `${t(`githubOps.${configString(config, 'operation') || 'issues.list'}`)}${configString(config, 'repo') ? ` · ${configString(config, 'repo')}` : ''}`;
      case 'proxmox':
        return configString(config, 'operation') === 'disk.grow' ? t('subtitle.grow', { count: Number(config.growGb) || 20 }) : t(`proxmoxOps.${configString(config, 'operation') || 'disks.list'}`);
      case 'doc':
        return configString(config, 'folder') || configString(config, 'title');
      case 'subworkflow':
        return allOptions.workflows.find((item) => item.id === configString(config, 'workflowId'))?.name ?? t('panel.subworkflow.choose');
      default:
        return '';
    }
  };

  const agentOf = (node: WorkflowNode) => {
    if (node.type !== 'agent') return {};
    const agent = agentFor(configString(node.config, 'agentKey') || draft.agentKey);
    const docIds = [...draft.docIds, ...configList(node.config, 'docIds')];
    const tools = configList(node.config, 'tools');
    return {
      color: agent?.color,
      name: agent?.name,
      attachments: {
        docs: options.docs.filter((doc) => docIds.includes(doc.id)).map((doc) => doc.title),
        tools: tools.length ? tools.length : null,
        totalTools: agent?.tools?.length ?? 0,
        model: configString(node.config, 'model'),
      },
    };
  };

  const problemsInfo = problemsContext(nodes, edges, draft.agentKey || null, knownIds(allOptions, [...allOptions.workflows.map((item) => item.id), workflowId ?? '']));
  const problemsOf = (node: WorkflowNode) => nodeProblems(node, problemsInfo).map((key) => t(key));
  const reservedIds = Object.keys(testing.outputs);

  const markDirty = () => {
    changeCount.current += 1;
    setDirty(true);
  };

  const changeGraph = (nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[], mergeKey = '') => {
    const now = Date.now();
    const merge = Boolean(mergeKey) && lastMerge.current.key === mergeKey && now - lastMerge.current.at < MERGE_MS;
    lastMerge.current = { key: mergeKey, at: now };
    if (!merge) {
      setPast((current) => [...current, { nodes, edges }].slice(-HISTORY_LIMIT));
      setFuture([]);
    }
    setNodes(nextNodes);
    setEdges(nextEdges);
    if (testing.simulation) testing.clearSimulation();
    markDirty();
  };

  const restore = (graph: Graph) => {
    lastMerge.current = { key: '', at: 0 };
    setNodes(graph.nodes);
    setEdges(graph.edges);
    if (selectedId && !graph.nodes.some((node) => node.id === selectedId)) setSelectedId(null);
    markDirty();
  };

  const undo = () => {
    const previous = past[past.length - 1];
    if (!previous) return;
    setPast(past.slice(0, -1));
    setFuture([{ nodes, edges }, ...future].slice(0, HISTORY_LIMIT));
    restore(previous);
  };

  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, { nodes, edges }].slice(-HISTORY_LIMIT));
    restore(next);
  };

  const selectNode = (id: string | null) => {
    setSelectedId(id);
    if (id) setDrawer(null);
  };

  const toggleDrawer = (kind: 'picker' | 'settings' | 'versions') => {
    setPickerFrom(selectedId);
    setSelectedId(null);
    setDrawer(drawer === kind ? null : kind);
  };

  const updateNode = (node: WorkflowNode) => {
    const before = nodes.find((item) => item.id === node.id);
    if (before && JSON.stringify(before.config) !== JSON.stringify(node.config)) testing.forgetTest(node.id);
    const ports = nodePorts(node);
    const keep = edges.filter((edge) => edge.from !== node.id || edge.port === ERROR_PORT || ports.includes(edge.port));
    changeGraph(nodes.map((item) => (item.id === node.id ? node : item)), keep, `node:${node.id}`);
  };

  const deleteNode = (id: string) => {
    changeGraph(nodes.filter((node) => node.id !== id), edges.filter((edge) => edge.from !== id && edge.to !== id));
    setSelectedId(null);
  };

  const copyOf = (source: WorkflowNode, name: string): WorkflowNode => ({
    ...source,
    id: nextNodeId(source.type, nodes, reservedIds),
    name,
    config: withConfigPorts(structuredClone(source.config), source.type),
    ...freeSpot(source.x + PASTE_OFFSET, source.y + PASTE_OFFSET, nodes),
  });

  const insertCopy = (source: WorkflowNode, name: string) => {
    if (source.type === 'trigger') return;
    const copy = copyOf(source, name);
    changeGraph([...nodes, copy], edges);
    selectNode(copy.id);
  };

  const duplicateNode = (id: string) => {
    const source = nodes.find((node) => node.id === id);
    if (source) insertCopy(source, t('copyName', { name: source.name }));
  };

  const addNode = (entry: Picker_Entry) => {
    const from = nodes.find((node) => node.id === pickerFrom) ?? tailNode(nodes, edges);
    const id = nextNodeId(entry.type, nodes, reservedIds);
    const node: WorkflowNode = {
      id,
      type: entry.type,
      name: t(entry.nameKey, entry.nameValues),
      note: '',
      ...freeSpot((from?.x ?? 0) + NEW_NODE_GAP, from?.y ?? 0, nodes),
      config: withConfigPorts(structuredClone(entry.config), entry.type),
    };
    const fromPorts = from ? nodePorts(from) : [];
    const port = fromPorts.find((item) => !edges.some((edge) => edge.from === from?.id && edge.port === item));
    changeGraph([...nodes, node], from && port ? [...edges, { id: `${from.id}-${port}-${id}`, from: from.id, port, to: id }] : edges);
    setDrawer(null);
    setPickerFrom(null);
    setSelectedId(id);
  };

  const arrange = () => {
    changeGraph(autoLayout(nodes, edges), edges);
    setFitKey((value) => value + 1);
  };

  const blockedBy = () => {
    const names = nodes.filter((node) => nodeProblems(node, problemsInfo).some((key) => !isWarning(key))).map((node) => node.name);
    if (!names.length) return false;
    setSaveError(t('problems.blocked', { steps: names.join(', ') }));
    return true;
  };

  const save = async () => {
    setSaveError('');
    const count = changeCount.current;
    const failure = await saveWorkflow({ ...draftPayload(draft), nodes, edges });
    if (failure) {
      setSaveError(failure);
      return false;
    }
    if (changeCount.current === count) setDirty(false);
    return true;
  };

  const toggleEnabled = async () => {
    if (!workflow) return;
    if (!workflow.enabled && blockedBy()) return;
    setSaveError('');
    const count = changeCount.current;
    const failure = await saveWorkflow(dirty ? { ...draftPayload(draft), nodes, edges, enabled: !workflow.enabled } : { enabled: !workflow.enabled });
    if (failure) setSaveError(failure);
    else if (changeCount.current === count) setDirty(false);
  };

  const runNow = async (data?: Record<string, unknown>) => {
    if (blockedBy()) return;
    if (dirty && !(await save())) return;
    const id = await runWorkflow(data);
    if (!id) return;
    setDataPanel(null);
    setRunsRefresh((value) => value + 1);
    openRun(id);
  };

  const simulateAll = async (data?: Record<string, unknown>) => {
    setDataPanel(null);
    setSelectedId(null);
    await testing.simulate(nodes, edges, data);
  };

  const applyWorkflow = (next: Workflow_Data) => {
    replaceWorkflow(next);
    setDraft(draftFrom(next));
    setNodes(withNodePorts(next.nodes));
    setEdges(next.edges);
    setPast([]);
    setFuture([]);
    setDirty(false);
  };

  const restored = (next: Workflow_Data) => {
    applyWorkflow(next);
    setDrawer(null);
    setAlert({ open: true, message: t('alerts.restored'), type: 'success' });
  };

  const exportCurrent = () => {
    if (workflow) exportWorkflow(workflow, draft, nodes, edges);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const parsed = await readWorkflowFile(file);
    if (!parsed) {
      setAlert({ open: true, message: t('alerts.importInvalid'), type: 'error' });
      return;
    }
    const result = await importWorkflow(parsed);
    if (typeof result === 'string') {
      setAlert({ open: true, message: result, type: 'error' });
      return;
    }
    setAlert({ open: true, message: t('alerts.imported'), type: 'success' });
    navigate(`${WORKFLOWS_PATH}/${result.id}`);
  };

  const startAgain = async (action: 'retry' | 'rerun') => {
    const id = await (action === 'retry' ? retryRun() : rerunRun());
    if (!id) return;
    setRunsRefresh((value) => value + 1);
    openRun(id);
  };

  const useRunData = () => {
    if (!run) return;
    testing.useRun(run);
    setParam('mode', null);
    setAlert({ open: true, message: t('alerts.dataLoaded'), type: 'success' });
  };

  const remove = async () => {
    if (await deleteWorkflow()) navigate(WORKFLOWS_PATH, { replace: true });
  };

  const duplicate = async () => {
    if (dirty && !(await save())) return;
    const id = await duplicateWorkflow();
    if (id) navigate(`${WORKFLOWS_PATH}/${id}`);
  };

  const leave = () => navigate(leaveTarget ?? (workflow?.projectId ? `${WORKFLOWS_PATH}?project=${workflow.projectId}` : WORKFLOWS_PATH));

  const stay = () => {
    setConfirmLeave(false);
    setLeaveTarget(null);
  };

  const goBack = () => {
    setLeaveTarget(null);
    if (dirty) setConfirmLeave(true);
    else leave();
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && key === 's') {
        event.preventDefault();
        if (dirty && !saving) save();
        return;
      }
      if (event.key === 'Escape') {
        if (document.querySelector('.Dropdown_Field.Open')) return;
        if (confirmLeave) stay();
        else if (selectedId) setSelectedId(null);
        else if (drawer) setDrawer(null);
        return;
      }
      if (mode !== 'edit' || !command || event.altKey || isTyping(event.target)) return;
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        redo();
      } else if (key === 'd' && selectedId) {
        event.preventDefault();
        duplicateNode(selectedId);
      } else if (key === 'c' && selectedId && !window.getSelection()?.toString()) {
        const node = nodes.find((item) => item.id === selectedId);
        if (node && node.type !== 'trigger') setClipboard(node);
      } else if (key === 'v' && clipboard) {
        event.preventDefault();
        insertCopy(clipboard, clipboard.name);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (loading) return <div className='Workflows_Page'><p className='Workflow_Note'>{t('loading')}</p></div>;
  if (error || !workflow) return <div className='Workflows_Page'><p className='Workflow_Note error'>{error || t('notFound')}</p></div>;

  const selected = nodes.find((node) => node.id === selectedId) ?? null;
  const liveRun = liveRuns[0];
  const simulation = testing.simulation;
  const simulatedStatuses: Record<string, WorkflowStepStatus> | undefined = simulation
    ? Object.fromEntries(nodes.map((node) => [node.id, simulation.steps.find((step) => step.nodeId === node.id)?.status ?? 'SKIPPED']))
    : undefined;

  return (
    <div className='Workflows_Page Workflow_Editor_Page'>
      <header className='Workflow_Header'>
        <div className='Workflow_Title'>
          <button type='button' className='Workflow_Back' onClick={goBack} aria-label={t('actions.back')} title={t('actions.back')}>
            <Icon.Chevron />
          </button>
          <div className='Workflow_Title_text'>
            <span className='Workflow_Name'>{draft.name || workflow.name}</span>
            <span className='Workflow_Title_meta'>
              <span className={`Workflow_Status ${workflow.enabled ? 'on' : 'off'}`}>{t(workflow.enabled ? 'state.on' : 'state.off')}</span>
              <span>{workflow.project?.name ?? t('filters.none')}</span>
              {workflow.nextRunAt && <span>{t('nextRun', { date: formatDateTime(workflow.nextRunAt) })}</span>}
              {dirty && <span className='Workflow_Unsaved'>{t('unsaved')}</span>}
              {liveRun && mode === 'edit' && (
                <button type='button' className='Workflow_Live' onClick={() => openRun(liveRun.id)}>
                  <span className='Workflow_Live_Dot' />
                  {t('liveBanner')}
                </button>
              )}
            </span>
          </div>
        </div>
        <div className='Workflow_Actions'>
          <div className='Workflow_Segmented' role='group' aria-label={t('modes.label')}>
            <button type='button' aria-pressed={mode === 'edit'} onClick={() => setParam('mode', null)}>{t('modes.edit')}</button>
            <button type='button' aria-pressed={mode === 'runs'} onClick={() => setParam('mode', 'runs')}>{t('modes.runs')}</button>
          </div>
          <button type='button' className='Workflow_Ghost' onClick={() => toggleDrawer('settings')}>
            <Icon.Settings />
            {t('actions.settings')}
          </button>
          <button type='button' className='Workflow_Ghost' onClick={toggleEnabled} disabled={saving}>{t(workflow.enabled ? 'actions.disable' : 'actions.enable')}</button>
          <button type='button' className='Workflow_Ghost' onClick={() => runNow()} disabled={saving}>
            <Icon.Send />
            {t('actions.runNow')}
          </button>
          <button type='button' className='Workflow_Ghost' onClick={() => setDataPanel(dataPanel === 'run' ? null : 'run')} disabled={saving} aria-pressed={dataPanel === 'run'}>
            {t('actions.runWithData')}
          </button>
          <button type='button' className='Workflow_Solid' onClick={save} disabled={!dirty || saving} title={t('shortcuts.save')}>
            {saving ? t('actions.saving') : t('actions.save')}
          </button>
        </div>
      </header>
      {confirmLeave && (
        <div className='Workflow_Leave' role='alertdialog' aria-label={t('leave.text')}>
          <span>{t('leave.text')}</span>
          <button type='button' className='Workflow_Danger' onClick={leave}>{t('leave.leave')}</button>
          <button type='button' className='Workflow_Ghost' onClick={stay}>{t('leave.stay')}</button>
        </div>
      )}
      {saveError && <p className='Workflow_Note error'>{saveError}</p>}
      {dataPanel && (
        <Run_With_Data
          busy={saving || testing.simulating}
          submitLabel={dataPanel === 'run' ? t('actions.runNow') : t('simulate.run')}
          onSubmit={(data) => (dataPanel === 'run' ? runNow(data) : simulateAll(data))}
          onCancel={() => setDataPanel(null)}
        />
      )}
      {mode === 'edit' && (testing.simulating || simulation || testing.simulationError) && (
        <div className={`Workflow_Sim_Bar${simulation?.status === 'failed' || testing.simulationError ? ' failed' : ''}`} role='status'>
          <span>
            {testing.simulating
              ? t('simulate.running')
              : testing.simulationError ||
                (simulation?.status === 'failed'
                  ? t('simulate.failed', { error: simulation.error ?? '' })
                  : t('simulate.done', { count: simulation?.steps.length ?? 0, tokens: simulation?.steps.reduce((total, step) => total + step.tokens, 0) ?? 0 }))}
          </span>
          {!testing.simulating && (
            <button type='button' className='Workflow_Ghost small' onClick={testing.clearSimulation}>
              {t('simulate.clear')}
            </button>
          )}
        </div>
      )}

      {mode === 'edit' ? (
        <section className='Workflow_Stage'>
          <Workflow_Canvas
            nodes={nodes}
            edges={edges}
            selectedId={selectedId}
            onSelect={selectNode}
            subtitle={subtitle}
            agentOf={agentOf}
            problemsOf={problemsOf}
            statuses={simulatedStatuses}
            onChange={changeGraph}
            deleteEnabled={!selected && !drawer && !confirmLeave}
            fitKey={fitKey}
            showMiniMap
          />
          <div className='Workflow_Stage_Tools'>
            <button type='button' className='Workflow_Solid' onClick={() => toggleDrawer('picker')}>
              <Icon.Plus />
              {t('palette.label')}
            </button>
            <div className='Workflow_Tool_Group' role='group' aria-label={t('toolbar.label')}>
              <button type='button' onClick={undo} disabled={!past.length} title={t('shortcuts.undo')}>{t('toolbar.undo')}</button>
              <button type='button' onClick={redo} disabled={!future.length} title={t('shortcuts.redo')}>{t('toolbar.redo')}</button>
              <button type='button' onClick={arrange} title={t('toolbar.layoutHint')}>{t('toolbar.layout')}</button>
            </div>
            <div className='Workflow_Tool_Group' role='group' aria-label={t('toolbar.more')}>
              <button type='button' onClick={() => simulateAll()} disabled={testing.simulating} title={t('simulate.hint')}>
                {testing.simulating ? t('simulate.running') : t('simulate.all')}
              </button>
              <button type='button' onClick={() => setDataPanel(dataPanel === 'simulate' ? null : 'simulate')} disabled={testing.simulating} title={t('simulate.withDataHint')}>
                {t('simulate.withData')}
              </button>
              <button type='button' onClick={() => toggleDrawer('versions')} aria-pressed={drawer === 'versions'}>{t('versions.title')}</button>
              <button type='button' onClick={exportCurrent} title={t('transfer.exportHint')}>{t('transfer.export')}</button>
              <button type='button' onClick={() => importInput.current?.click()} title={t('transfer.importHint')}>{t('transfer.import')}</button>
            </div>
            <input
              ref={importInput}
              className='Workflow_File_Input'
              type='file'
              accept='application/json,.json'
              aria-label={t('transfer.import')}
              onChange={(event) => {
                importFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <p className='Workflow_Stage_Hint'>{t('editorHint')}</p>
          {drawer === 'picker' && <Node_Picker agents={options.agents} onPick={addNode} onClose={() => setDrawer(null)} />}
          {drawer === 'versions' && workflowId && (
            <Workflow_Versions
              workflowId={workflowId}
              dirty={dirty}
              onRestored={restored}
              onError={(message) => setAlert({ open: true, message, type: 'error' })}
              onClose={() => setDrawer(null)}
            />
          )}
          {drawer === 'settings' && (
            <div className='Workflow_Drawer wide' role='dialog' aria-label={t('settings.title')}>
              <header>
                <span className='Workflow_Drawer_title'>{t('settings.title')}</span>
                <button type='button' className='Workflow_Drawer_close' onClick={() => setDrawer(null)} aria-label={t('actions.close')}>
                  <Icon.Close />
                </button>
              </header>
              <div className='Workflow_Drawer_body'>
                <Workflow_Settings
                  draft={draft}
                  options={options}
                  onChange={(patch) => {
                    setDraft((current) => ({ ...current, ...patch }));
                    markDirty();
                  }}
                  onDelete={remove}
                  onDuplicate={duplicate}
                />
              </div>
            </div>
          )}
          {selected && (
            <Node_Editor
              key={selected.id}
              node={selected}
              nodes={nodes}
              edges={edges}
              outputs={testing.outputs}
              test={testing.tests[selected.id]}
              testError={testing.errors[selected.id]}
              testing={Boolean(testing.testing[selected.id])}
              options={options}
              workflowAgent={draft.agentKey || null}
              problems={problemsOf(selected)}
              agentOf={agentOf}
              onChange={updateNode}
              onTest={(dryRun) => testing.testNode(selected.id, nodes, edges, dryRun)}
              onDuplicate={() => duplicateNode(selected.id)}
              onDelete={() => deleteNode(selected.id)}
              onClose={() => setSelectedId(null)}
            />
          )}
        </section>
      ) : (
        <section className='Workflow_Runs'>
          <aside className='Workflow_Runs_Side'>
            <Runs_Filter_Bar filter={runFilter} search={searchText} onFilter={(key) => setParam('runs', key === 'all' ? null : key)} onSearch={setSearchText} />
            <Runs_List runs={runs} selectedId={runId} onOpen={(item) => setParam('run', item.id)} />
          </aside>
          <div className='Workflow_Runs_Main'>
            {run ? (
              <Run_View
                key={run.id}
                run={run}
                subtitle={subtitle}
                agentOf={agentOf}
                onCancel={cancelRun}
                onResume={resumeRun}
                onRetry={() => startAgain('retry')}
                onRerun={() => startAgain('rerun')}
                onUseData={useRunData}
                onOpenRun={openRun}
              />
            ) : (
              <p className={`Workflow_Note${runError ? ' error' : ''}`}>{runError || (runId ? t('loading') : t('runs.none'))}</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

const Workflow = () => {
  const { workflowId } = useParams();
  return <Workflow_Editor key={workflowId} workflowId={workflowId} />;
};

export default Workflow;
