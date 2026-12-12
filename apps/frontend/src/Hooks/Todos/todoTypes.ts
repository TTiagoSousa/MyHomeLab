export type TodoStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export type TodoPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export const TODO_STATUSES: TodoStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

export const TODO_PRIORITIES: TodoPriority[] = ['HIGH', 'MEDIUM', 'LOW'];

export const TODO_VIEWS = ['all', 'today', 'week'] as const;

export type TodoView = (typeof TODO_VIEWS)[number];

export interface TodoList {
  id: string;
  name: string;
  color: string | null;
  position: number;
  parentId: string | null;
  openCount: number;
  synced: boolean;
}

export const listLabel = (list: Pick<TodoList, 'name' | 'parentId'>, lists: Pick<TodoList, 'id' | 'name'>[]) => {
  const parent = list.parentId ? lists.find((item) => item.id === list.parentId) : undefined;
  return parent ? `${parent.name} / ${list.name}` : list.name;
};

export const listsInOrder = <List extends Pick<TodoList, 'id' | 'parentId'>>(lists: List[]): List[] => {
  const ids = new Set(lists.map((list) => list.id));
  const top = lists.filter((list) => !list.parentId || !ids.has(list.parentId));
  return top.flatMap((list) => [list, ...lists.filter((child) => child.parentId === list.id)]);
};

export interface Todo {
  id: string;
  listId: string;
  parentId: string | null;
  title: string;
  notes: string | null;
  dueAt: string | null;
  dueAllDay: boolean;
  priority: TodoPriority | null;
  status: TodoStatus;
  completedAt: string | null;
  links: string[];
  agentName: string | null;
  subject: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TodoPayload {
  listId?: string;
  parentId?: string | null;
  title?: string;
  notes?: string | null;
  dueAt?: string | null;
  dueAllDay?: boolean;
  priority?: TodoPriority | null;
  status?: TodoStatus;
  links?: string[];
}

export const isOpenTodo = (todo: Todo) => todo.status === 'OPEN' || todo.status === 'IN_PROGRESS';
