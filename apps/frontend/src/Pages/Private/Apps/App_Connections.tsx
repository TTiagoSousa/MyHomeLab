import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { App_Mcp_Status } from '../../../Hooks/ConnectedAccount/useAppMcp';
import { formatRelativeTime } from './relativeTime';
import './App_Connections.scss';

export type App_Connection_State = 'on' | 'off' | 'error' | 'none';

interface Connection_Row_Props {
  name: string;
  state: App_Connection_State;
  label: string;
  hint: string;
  detail?: string | null;
  error?: string | null;
  actions?: ReactNode;
  children?: ReactNode;
}

const Connection_Row = ({ name, state, label, hint, detail, error, actions, children }: Connection_Row_Props) => (
  <li className={`App_Connection ${state}`}>
    <span className='App_Connection_dot' />
    <div className='App_Connection_text'>
      <span className='App_Connection_name'>
        {name}
        <span className='App_Connection_state'>{label}</span>
      </span>
      <span className='App_Connection_hint'>{hint}</span>
      {detail && <span className='App_Connection_hint'>{detail}</span>}
      {children}
      {error && <span className='App_Connection_error'>{error}</span>}
    </div>
    {actions && <div className='App_Connection_actions'>{actions}</div>}
  </li>
);

interface App_Connections_Props {
  apiConnected: boolean;
  apiHint: string;
  mcpAvailable: boolean;
  mcp: App_Mcp_Status | null;
  mcpHint: string;
  checking: boolean;
  removing: boolean;
  onConnect: () => void;
  onCheck: () => void;
  onRemove: () => Promise<boolean>;
}

const App_Connections = ({ apiConnected, apiHint, mcpAvailable, mcp, mcpHint, checking, removing, onConnect, onCheck, onRemove }: App_Connections_Props) => {
  const { t } = useTranslation('addons');
  const [confirming, setConfirming] = useState(false);

  const servers = mcp?.connected ? mcp.servers : [];
  const missing = servers.filter((server) => server.state === 'missing');
  const mcpState: App_Connection_State = !mcpAvailable
    ? 'none'
    : !mcp?.connected
      ? 'off'
      : servers.length && servers.every((server) => server.state === 'error')
        ? 'error'
        : !servers.length && mcp.lastError
          ? 'error'
          : 'on';
  const mcpDetail =
    mcp?.connected && !mcp.lastError
      ? [
          mcp.toolCount !== null ? t('apps.connections.tools', { count: mcp.toolCount }) : null,
          t('apps.connections.checked', { when: formatRelativeTime(mcp.checkedAt, t) }),
        ]
          .filter(Boolean)
          .join(' · ')
      : mcp && !mcp.configured
        ? t('apps.connections.notConfigured')
        : null;

  const mcpActions =
    mcpState === 'none' ? null : mcp?.connected ? (
      confirming ? (
        <>
          <button type='button' onClick={() => setConfirming(false)} disabled={removing}>
            {t('common:actions.cancel')}
          </button>
          <button
            type='button'
            className='danger confirm'
            disabled={removing}
            onClick={async () => {
              if (await onRemove()) setConfirming(false);
            }}
          >
            {t('apps.connections.confirmRemove')}
          </button>
        </>
      ) : (
        <>
          <button type='button' onClick={onCheck} disabled={checking}>
            {checking ? t('apps.account.checking') : t('apps.account.check')}
          </button>
          {(mcpState === 'error' || missing.length > 0) && (
            <button type='button' onClick={onConnect}>
              {t('apps.connections.reconnect')}
            </button>
          )}
          <button type='button' className='danger' onClick={() => setConfirming(true)}>
            {t('apps.connections.remove')}
          </button>
        </>
      )
    ) : (
      <button type='button' className='primary' onClick={onConnect} disabled={!mcp?.configured}>
        {t('apps.connections.connect')}
      </button>
    );

  return (
    <div className='App_Connections'>
      <span className='App_Connections_title'>{t('apps.connections.title')}</span>
      <ul className='App_Connections_list'>
        <Connection_Row
          name={t('apps.connections.api')}
          state={apiConnected ? 'on' : 'off'}
          label={t(`apps.connections.states.${apiConnected ? 'on' : 'off'}`)}
          hint={apiHint}
        />
        <Connection_Row
          name={t('apps.connections.mcp')}
          state={mcpState}
          label={t(`apps.connections.states.${mcpState}`)}
          hint={mcpState === 'none' ? t('apps.connections.noMcp') : mcpHint}
          detail={mcpDetail}
          error={mcp?.lastError}
          actions={mcpActions}
        >
          {servers.length > 1 && (
            <>
              <ul className='App_Connection_servers'>
                {servers.map((server) => (
                  <li key={server.key} className={server.state}>
                    <span className='App_Connection_dot' />
                    {server.name}
                    <span>{t(`apps.connections.serverStates.${server.state}`)}</span>
                  </li>
                ))}
              </ul>
              {missing.length > 0 && (
                <span className='App_Connection_hint'>{t('apps.connections.missingHint', { names: missing.map((server) => server.name).join(', ') })}</span>
              )}
            </>
          )}
        </Connection_Row>
      </ul>
    </div>
  );
};

export default App_Connections;
