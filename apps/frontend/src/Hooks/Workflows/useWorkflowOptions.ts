import { useConnectedAccounts } from '../ConnectedAccount/useConnectedAccounts';
import { accountLabel } from '../ConnectedAccount/accountLabel';
import { useAgentNames } from '../Agent/useAgentNames';
import { useTodoLists } from '../Todos/useTodoLists';
import { listLabel, listsInOrder } from '../Todos/todoTypes';
import { useBoardProjects } from '../Board/useBoardProjects';
import { useDocs } from '../Docs/useDocs';
import { useWorkflows } from './useWorkflows';
import { useServers } from '../Servers/useServers';
import type { BoardProject } from '../Board/boardTypes';
import type { ScheduleAgent } from '../Schedules/scheduleTypes';

export interface Workflow_Options {
  gmailAccounts: { id: string; label: string }[];
  agents: ScheduleAgent[];
  todoLists: { id: string; name: string }[];
  projects: BoardProject[];
  docs: { id: string; title: string }[];
  workflows: { id: string; name: string }[];
  servers: { id: string; name: string }[];
  apps: { id: string; label: string; provider: string; serverConnectionId: string | null }[];
}

const NO_DOC_FILTERS = { search: '', kind: '' as const, linkType: '' as const, sort: 'title' as const };

export const useWorkflowOptions = (): Workflow_Options => {
  const { connectedAccounts } = useConnectedAccounts('GMAIL');
  const { agents } = useAgentNames();
  const { lists } = useTodoLists();
  const { projects } = useBoardProjects();
  const { docs } = useDocs(NO_DOC_FILTERS);
  const { workflows } = useWorkflows();
  const { servers } = useServers();
  const { connectedAccounts: allAccounts } = useConnectedAccounts();

  return {
    gmailAccounts: connectedAccounts.map((account) => ({ id: account.id, label: accountLabel(account) })),
    agents: agents.filter((agent) => agent.isActive),
    todoLists: listsInOrder(lists).map((list) => ({ id: list.id, name: listLabel(list, lists) })),
    projects,
    docs: docs.map((doc) => ({ id: doc.id, title: doc.title })),
    workflows: workflows.map((workflow) => ({ id: workflow.id, name: workflow.name })),
    servers: servers.map((server) => ({ id: server.id, name: server.name })),
    apps: allAccounts.filter((account) => account.provider !== 'GMAIL').map((account) => ({ id: account.id, label: accountLabel(account), provider: account.provider, serverConnectionId: account.serverConnectionId ?? null })),
  };
};
