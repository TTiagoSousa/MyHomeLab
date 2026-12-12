import { TaskRemote } from '../remote/taskRemote';
import {
  createTaskList,
  deleteTask,
  deleteTaskList,
  insertTask,
  listTaskLists,
  listTasks,
  moveTask,
  patchTask,
  renameTaskList,
} from './google-tasks.client';

/** As tarefas de um email do Google Tasks, com um token já válido. */
export const googleRemote = (accessToken: string): TaskRemote => ({
  listLists: () => listTaskLists(accessToken),
  createList: (title) => createTaskList(accessToken, title),
  renameList: (listId, title) => renameTaskList(accessToken, listId, title),
  deleteList: (listId) => deleteTaskList(accessToken, listId),
  listTasks: (listId) => listTasks(accessToken, listId),
  insertTask: (listId, task, parentId) =>
    insertTask(accessToken, listId, task, parentId),
  patchTask: (listId, taskId, task) =>
    patchTask(accessToken, listId, taskId, task),
  deleteTask: (listId, taskId) => deleteTask(accessToken, listId, taskId),
  moveTask: (listId, taskId, parentId) =>
    moveTask(accessToken, listId, taskId, parentId),
});
