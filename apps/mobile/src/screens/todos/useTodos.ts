import { useEffect, useState } from 'react';
import { errorText } from '../../api/errorText';
import { createTodo, setTodoStatus, todoLists, todos as fetchTodoItems, type NewTodo, type Todo, type TodoList } from '../../api/planner';
import { useNotice } from '../../context/NoticeContext';
import { isOpenTodo } from './todoDates';

export const useTodos = (status: 'open' | 'all') => {
  const { notify } = useNotice();
  const [todos, setTodos] = useState<Todo[]>([]);
  const [lists, setLists] = useState<TodoList[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const fetchTodos = async () => {
    try {
      const [items, allLists] = await Promise.all([fetchTodoItems(status), todoLists()]);
      setTodos(items);
      setLists(allLists);
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchTodos();
  }, []);

  const refresh = () => {
    setRefreshing(true);
    fetchTodos();
  };

  const toggle = async (todo: Todo) => {
    const next = isOpenTodo(todo) ? 'DONE' : 'OPEN';
    setBusyId(todo.id);
    setTodos((current) => current.map((item) => (item.id === todo.id ? { ...item, status: next } : item)));
    try {
      const saved = await setTodoStatus(todo.id, next);
      setTodos((current) => current.map((item) => (item.id === todo.id ? { ...item, ...saved } : item)));
    } catch (failure) {
      setTodos((current) => current.map((item) => (item.id === todo.id ? todo : item)));
      notify(errorText(failure), 'error');
    } finally {
      setBusyId('');
    }
  };

  const add = async (todo: NewTodo) => {
    try {
      const created = await createTodo(todo);
      setTodos((current) => [...current, created]);
      return true;
    } catch (failure) {
      notify(errorText(failure), 'error');
      return false;
    }
  };

  return { todos, lists, loading, refreshing, error, busyId, refresh, toggle, add };
};
