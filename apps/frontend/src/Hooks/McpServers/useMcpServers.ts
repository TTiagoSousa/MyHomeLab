import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';
import type { ConnectionProvider } from '../ConnectedAccount/useConnectedAccounts';

export interface McpTool {
  name: string;
  description: string;
  readOnly: boolean;
}

export type McpTransport = 'http' | 'stdio';

export interface McpServer {
  id: string;
  key: string;
  name: string;
  transport: McpTransport;
  url: string;
  command: string;
  args: string[];
  envKeys: string[];
  hasSecret: boolean;
  builtin: string | null;
  selfHosted: boolean;
  enabled: boolean;
  instructions: string;
  agentKeys: string[];
  allowedTools: string[];
  tools: McpTool[];
  checkedAt: string | null;
  lastError: string | null;
}

export interface AppMcp {
  accountId: string;
  provider: ConnectionProvider;
  label: string;
  state: 'on' | 'off' | 'auto';
  agents: string[];
}

export interface McpServerInput {
  name?: string;
  transport?: McpTransport;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  secret?: string;
  instructions?: string;
  enabled?: boolean;
  agentKeys?: string[];
  allowedTools?: string[];
}

const messageOf = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useMcpServers = () => {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [apps, setApps] = useState<AppMcp[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchMcpServers = async () => {
    setLoading(true);
    try {
      const response = await http.get(End_Points.Mcp_Servers_Endpoint(), { withCredentials: true });
      setServers(response.data.servers);
      setApps(response.data.apps);
      setError('');
    } catch (failure: any) {
      setError(messageOf(failure));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMcpServers();
  }, []);

  return { servers, apps, loading, error, fetchMcpServers };
};

export const useMcpServerActions = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async <T,>(action: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError('');
    try {
      return await action();
    } catch (failure: any) {
      setError(messageOf(failure));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const probe = (input: McpServerInput) => run(async () => (await http.post<McpTool[]>(End_Points.Mcp_Servers_Probe_Endpoint(), input, { withCredentials: true })).data);

  const create = (input: McpServerInput) => run(async () => (await http.post<McpServer>(End_Points.Mcp_Servers_Endpoint(), input, { withCredentials: true })).data);

  const update = (id: string, input: McpServerInput) => run(async () => (await http.patch<McpServer>(End_Points.Mcp_Server_Endpoint(id), input, { withCredentials: true })).data);

  const test = (id: string) => run(async () => (await http.post<McpServer>(End_Points.Mcp_Server_Test_Endpoint(id), {}, { withCredentials: true })).data);

  const remove = (id: string) => run(async () => (await http.delete(End_Points.Mcp_Server_Endpoint(id), { withCredentials: true }), true));

  return { busy, error, setError, probe, create, update, test, remove };
};
