import { useConnectedAccounts } from '../ConnectedAccount/useConnectedAccounts';
import { accountLabel } from '../ConnectedAccount/accountLabel';
import { useAgentNames } from '../Agent/useAgentNames';
import { useTodoLists } from '../Todos/useTodoLists';
import { useBoardProjects } from '../Board/useBoardProjects';
import { useDocs } from '../Docs/useDocs';
import type { BoardProject } from '../Board/boardTypes';
import type { ScheduleAgent } from '../Schedules/scheduleTypes';

export interface Workflow_Options {
  gmailAccounts: { id: string; label: string }[];
  agents: ScheduleAgent[];
  todoLists: { id: string; name: string }[];
  projects: BoardProject[];
  docs: { id: string; title: string }[];
}

const NO_DOC_FILTERS = { search: '', kind: '' as const, linkType: '' as const, sort: 'title' as const };

export const useWorkflowOptions = (): Workflow_Options => {
  const { connectedAccounts } = useConnectedAccounts('GMAIL');
  const { agents } = useAgentNames();
  const { lists } = useTodoLists();
  const { projects } = useBoardProjects();
  const { docs } = useDocs(NO_DOC_FILTERS);

  return {
    gmailAccounts: connectedAccounts.map((account) => ({ id: account.id, label: accountLabel(account) })),
    agents: agents.filter((agent) => agent.isActive),
    todoLists: lists.map((list) => ({ id: list.id, name: list.name })),
    projects,
    docs: docs.map((doc) => ({ id: doc.id, title: doc.title })),
  };
};
