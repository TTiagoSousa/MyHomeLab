import type { Todo } from '../../api/planner';
import { addDays, localDayKey, todayKey } from '../../utils/days';

export const TODO_SECTIONS = ['overdue', 'today', 'tomorrow', 'week', 'later', 'noDate'] as const;

export type TodoSection = (typeof TODO_SECTIONS)[number];

export const isOpenTodo = (todo: Pick<Todo, 'status'>) => todo.status === 'OPEN' || todo.status === 'IN_PROGRESS';

export const dueDayKey = (todo: Pick<Todo, 'dueAt' | 'dueAllDay'>) => {
  if (!todo.dueAt) return null;
  return todo.dueAllDay ? todo.dueAt.slice(0, 10) : localDayKey(new Date(todo.dueAt));
};

export const sectionOf = (todo: Todo, today = todayKey()): TodoSection => {
  const day = dueDayKey(todo);
  if (!day) return 'noDate';
  if (day < today) return 'overdue';
  if (day === today) return 'today';
  if (day === addDays(today, 1)) return 'tomorrow';
  if (day <= addDays(today, 7)) return 'week';
  return 'later';
};

export const dueOn = (dayKey: string | null) => (dayKey ? { dueAt: `${dayKey}T00:00:00.000Z`, dueAllDay: true } : {});
