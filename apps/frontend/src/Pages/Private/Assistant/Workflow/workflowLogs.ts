import type { AgentLog } from '../../../../Hooks/Agent/useAgentLogs';

export interface LogRow {
  log: AgentLog;
  count: number;
}

const sameAction = (a: AgentLog, b: AgentLog) =>
  a.kind === 'ACTION' && b.kind === 'ACTION' && a.agent === b.agent && a.text === b.text;

export const collapseRepeats = (logs: AgentLog[]): LogRow[] =>
  logs.reduce<LogRow[]>((rows, log) => {
    const last = rows[rows.length - 1];
    if (last && sameAction(last.log, log)) {
      rows[rows.length - 1] = { log: last.log, count: last.count + 1 };
      return rows;
    }
    rows.push({ log, count: 1 });
    return rows;
  }, []);
