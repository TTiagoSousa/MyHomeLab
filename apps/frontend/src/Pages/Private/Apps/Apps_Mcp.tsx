import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import App_Row from './App_Row';
import { APP_KINDS } from './appsCatalog';
import * as Icon from '../../../Imports/icons';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import Mcp_Server_Modal from '../../../Components/Modals/Mcp_Server_Modal/Mcp_Server_Modal';
import { useAgents } from '../../../Hooks/Agent/useAgents';
import { useMcpServers, type McpServer } from '../../../Hooks/McpServers/useMcpServers';

type Mcp_Group = '' | 'builtin' | 'custom' | 'apps';

const GROUPS: Exclude<Mcp_Group, ''>[] = ['builtin', 'custom', 'apps'];

interface Apps_Mcp_Props {
  search: string;
  onSearch: (value: string) => void;
}

const Apps_Mcp = ({ search, onSearch }: Apps_Mcp_Props) => {
  const { t } = useTranslation('addons');
  const navigate = useNavigate();
  const { servers, apps, loading, error, fetchMcpServers } = useMcpServers();
  const { agents } = useAgents();
  const [group, setGroup] = useState<Mcp_Group>('');
  const [editing, setEditing] = useState<McpServer | 'new' | null>(null);

  const agentNames = (keys: string[]) => {
    const names = agents.filter((agent) => keys.includes(agent.key)).map((agent) => agent.name);
    return names.length ? names.join(', ') : t('mcp.noAgents');
  };

  const statusOf = (server: McpServer) => {
    if (!server.enabled) return t('mcp.state.disabled');
    if (server.lastError) return t('mcp.state.error');
    return t('mcp.state.on');
  };

  const words = search.trim().toLowerCase();
  const matches = (text: string) => !words || text.toLowerCase().includes(words);

  const serverRows = servers
    .map((server) => ({
      server,
      group: server.builtin ? ('builtin' as const) : ('custom' as const),
      description: `${t('mcp.toolsCount', { count: server.allowedTools.length, total: server.tools.length })} · ${agentNames(server.agentKeys)}`,
    }))
    .filter((row) => (!group || row.group === group) && matches(`${row.server.name} ${row.server.url} ${row.server.command} ${row.server.args.join(' ')} ${row.server.instructions} ${row.description}`));

  const appRows = apps
    .map((app) => ({ app, kind: APP_KINDS[app.provider] }))
    .filter(({ app, kind }) => (!group || group === 'apps') && matches(`${t(kind.titleKey)} ${app.label} ${app.agents.join(' ')}`));

  const groupOptions = [{ value: '', label: t('mcp.allGroups') }, ...GROUPS.map((value) => ({ value, label: t(`mcp.groups.${value}`) }))];

  const saved = () => {
    setEditing(null);
    fetchMcpServers();
  };

  const renderServers = (kind: 'builtin' | 'custom') => {
    const rows = serverRows.filter((row) => row.group === kind);
    if (!rows.length) return null;
    return (
      <>
        <span className='Apps_mcp_group'>{t(`mcp.groups.${kind}`)}</span>
        {rows.map(({ server, description }) => (
          <App_Row
            key={server.id}
            icon={server.builtin ? <Icon.Spark /> : server.transport === 'stdio' ? <Icon.Server /> : <Icon.World />}
            name={server.name}
            description={description}
            status={statusOf(server)}
            connected={server.enabled && !server.lastError}
            onOpen={() => setEditing(server)}
          />
        ))}
      </>
    );
  };

  const empty = !serverRows.length && !appRows.length;

  return (
    <>
      <div className='Apps_filters Apps_mcp_filters'>
        <label className='Apps_search'>
          <Icon.Search />
          <input type='search' value={search} placeholder={t('mcp.search')} aria-label={t('mcp.search')} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <Global_Dropdown value={group} options={groupOptions} onChange={(value) => setGroup(value as Mcp_Group)} searchable={false} />
        <button type='button' className='Apps_mcp_add' onClick={() => setEditing('new')}>
          <Icon.Plus />
          {t('mcp.add')}
        </button>
      </div>

      <section className='Apps_section Apps_apps Apps_mcp'>
        <header className='Apps_catalog_head'>
          <div className='Apps_section_title'>
            <Icon.Flow />
            <div>
              <span>{t('mcp.title')}</span>
              <p>{t('mcp.description')}</p>
            </div>
          </div>
        </header>

        {loading && !servers.length && <p className='Apps_section_note'>{t('mcp.loading')}</p>}
        {error && <p className='Apps_section_note error'>{error}</p>}

        {renderServers('builtin')}
        {renderServers('custom')}

        {appRows.length > 0 && (
          <>
            <span className='Apps_mcp_group'>{t('mcp.groups.apps')}</span>
            {appRows.map(({ app, kind }) => {
              const KindIcon = kind.icon;
              return (
                <App_Row
                  key={app.accountId}
                  icon={<KindIcon />}
                  name={`${t(kind.titleKey)} · ${app.label}`}
                  description={app.agents.length ? app.agents.join(', ') : t('mcp.noAgents')}
                  status={t(`mcp.appState.${app.state}`)}
                  connected={app.state !== 'off'}
                  onOpen={() => navigate(kind.listPath ?? '/MyHomeLab/Apps')}
                />
              );
            })}
          </>
        )}

        {!loading && empty && <p className='Apps_section_note'>{t('mcp.noResults')}</p>}
      </section>

      {editing && <Mcp_Server_Modal server={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </>
  );
};

export default Apps_Mcp;
