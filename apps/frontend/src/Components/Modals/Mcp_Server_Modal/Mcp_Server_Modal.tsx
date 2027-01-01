import './Mcp_Server_Modal.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useAuth } from '../../../Contexts/Auth_Context';
import { useAgents } from '../../../Hooks/Agent/useAgents';
import { joinCommandLine, parseEnvLines, splitCommandLine } from '../../../Hooks/McpServers/mcpProgram';
import { useMcpServerActions, type McpServer, type McpServerInput, type McpTool, type McpTransport } from '../../../Hooks/McpServers/useMcpServers';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Mcp_Server_Modal_Props {
  server: McpServer | null;
  onClose: () => void;
  onSaved: () => void;
}

const Mcp_Server_Modal = ({ server, onClose, onSaved }: Mcp_Server_Modal_Props) => {
  const { t } = useTranslation('addons');
  const { agents } = useAgents();
  const { role } = useAuth();
  const { busy, error, setError, probe, create, update, test, remove } = useMcpServerActions();
  const builtin = Boolean(server?.builtin);
  const fixedUrl = builtin && !server?.selfHosted;
  const [name, setName] = useState(server?.name ?? '');
  const [url, setUrl] = useState(server?.url ?? '');
  const [secret, setSecret] = useState('');
  const [transport, setTransport] = useState<McpTransport>(server?.transport ?? 'http');
  const savedCommandLine = server ? joinCommandLine(server.command, server.args) : '';
  const [commandLine, setCommandLine] = useState(savedCommandLine);
  const [envText, setEnvText] = useState('');
  const stdio = transport === 'stdio';
  const target = stdio ? commandLine.trim() : url.trim();
  const [instructions, setInstructions] = useState(server?.instructions ?? '');
  const [agentKeys, setAgentKeys] = useState<string[]>(server?.agentKeys ?? []);
  const [tools, setTools] = useState<McpTool[]>(server?.tools ?? []);
  const [allowedTools, setAllowedTools] = useState<string[]>(server?.allowedTools ?? []);
  const [checkError, setCheckError] = useState(server?.lastError ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const toggle = (list: string[], value: string, on: boolean) => (on ? [...new Set([...list, value])] : list.filter((item) => item !== value));

  const programInput = (): McpServerInput | null => {
    const [command, ...args] = splitCommandLine(commandLine);
    const env = envText.trim() ? parseEnvLines(envText) : undefined;
    if (env === null) {
      setError(t('mcp.modal.envInvalid'));
      return null;
    }
    return { command, args, ...(env ? { env } : {}) };
  };

  const loadProgramTools = async () => {
    const input = programInput();
    if (!input) return;
    const changed = Boolean(input.env) || commandLine.trim() !== savedCommandLine;
    const result = server ? (changed ? await update(server.id, input) : await test(server.id)) : await probe({ transport: 'stdio', ...input });
    if (!result) return;
    const found = Array.isArray(result) ? result : result.tools;
    setTools(found);
    setCheckError(Array.isArray(result) ? '' : (result.lastError ?? ''));
    if (Array.isArray(result) || !server?.tools.length) setAllowedTools(found.filter((tool) => tool.readOnly).map((tool) => tool.name));
    else setAllowedTools((current) => current.filter((item) => found.some((tool) => tool.name === item)));
  };

  const loadTools = async () => {
    if (stdio) return loadProgramTools();
    if (server && !secret && url.trim() === server.url) {
      const tested = await test(server.id);
      if (!tested) return;
      setTools(tested.tools);
      setAllowedTools((current) => current.filter((item) => tested.tools.some((tool) => tool.name === item)));
      setCheckError(tested.lastError ?? '');
      return;
    }
    const found = await probe({ url: url.trim(), secret: secret.trim() || undefined });
    if (!found) return;
    setTools(found);
    setCheckError('');
    if (!server || !server.tools.length) setAllowedTools(found.filter((tool) => tool.readOnly).map((tool) => tool.name));
  };

  const save = async (enabled?: boolean) => {
    if (!name.trim() || !target) {
      setError(t(stdio ? 'mcp.modal.requiredCommand' : 'mcp.modal.required'));
      return;
    }
    const program = stdio ? programInput() : null;
    if (stdio && !program) return;
    const connection = stdio
      ? { ...(server ? {} : { transport }), ...program }
      : { ...(fixedUrl ? {} : { url: url.trim() }), ...(secret.trim() ? { secret: secret.trim() } : {}) };
    const input = {
      ...(builtin ? {} : { name: name.trim() }),
      ...connection,
      instructions,
      agentKeys,
      allowedTools,
      ...(enabled === undefined ? {} : { enabled }),
    };
    const saved = server ? await update(server.id, input) : await create(input);
    if (saved) onSaved();
  };

  const removeSecret = async () => {
    if (server && (await update(server.id, { secret: '' }))) onSaved();
  };

  const removeEnv = async () => {
    if (server && (await update(server.id, { env: {} }))) onSaved();
  };

  const removeServer = async () => {
    if (server && (await remove(server.id))) onSaved();
  };

  return (
    <Modal_Shell overlayClassName='Mcp_Server_Modal_Overlay' className='Mcp_Server_Modal' onClose={onClose} label={server ? server.name : t('mcp.modal.newTitle')}>
      <header className='Mcp_Server_Modal_Head'>
        <span className='Mcp_Server_Modal_Title'>{server ? server.name : t('mcp.modal.newTitle')}</span>
        {builtin && <span className='Mcp_Server_Modal_Tag'>{t('mcp.builtinTag')}</span>}
      </header>

      <div className='Mcp_Server_Modal_Body'>
        {!server && role === 'ADMIN' && (
          <div className='Mcp_Server_Modal_Field'>
            <span className='Mcp_Server_Modal_Label'>{t('mcp.modal.transport')}</span>
            <div className='Mcp_Server_Modal_Kinds' role='radiogroup' aria-label={t('mcp.modal.transport')}>
              {(['http', 'stdio'] as const).map((option) => (
                <button key={option} type='button' role='radio' aria-checked={transport === option} className={transport === option ? 'active' : ''} onClick={() => setTransport(option)}>
                  {t(`mcp.modal.transports.${option}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className='Mcp_Server_Modal_Row'>
          <div className='Mcp_Server_Modal_Field'>
            <label htmlFor='mcp-name'>{t('mcp.modal.name')}</label>
            <Global_Input id='mcp-name' value={name} onChange={(e) => setName(e.target.value)} placeholder='Kiwi.com' disabled={builtin} />
          </div>
          {stdio ? (
            <div className='Mcp_Server_Modal_Field grow'>
              <label htmlFor='mcp-command'>{t('mcp.modal.command')}</label>
              <Global_Input id='mcp-command' value={commandLine} onChange={(e) => setCommandLine(e.target.value)} placeholder='npx -y @google-cloud/gcloud-mcp' />
            </div>
          ) : (
            <div className='Mcp_Server_Modal_Field grow'>
              <label htmlFor='mcp-url'>{t('mcp.modal.url')}</label>
              <Global_Input id='mcp-url' value={url} onChange={(e) => setUrl(e.target.value)} placeholder={server?.selfHosted ? 'http://192.168.1.50:8000/mcp' : 'https://mcp.example.com/mcp'} disabled={fixedUrl} />
            </div>
          )}
        </div>
        {stdio && <p className='Mcp_Server_Modal_Hint'>{t('mcp.modal.commandHint')}</p>}
        {server?.selfHosted && <p className='Mcp_Server_Modal_Hint'>{t(`mcp.selfHosted.${server.builtin}`)}</p>}

        {stdio && (
          <div className='Mcp_Server_Modal_Field'>
            <label htmlFor='mcp-env'>{t('mcp.modal.env')}</label>
            <textarea
              id='mcp-env'
              rows={3}
              value={envText}
              onChange={(e) => setEnvText(e.target.value)}
              placeholder={server?.envKeys.length ? t('mcp.modal.envKept', { names: server.envKeys.join(', ') }) : 'CLOUDSDK_CORE_PROJECT=my-project'}
              spellCheck={false}
            />
            <span className='Mcp_Server_Modal_Hint'>
              {t('mcp.modal.envHint')}
              {Boolean(server?.envKeys.length) && (
                <button type='button' className='Mcp_Server_Modal_Link' onClick={() => void removeEnv()} disabled={busy}>
                  {t('mcp.modal.envRemove')}
                </button>
              )}
            </span>
          </div>
        )}

        {!stdio && (
          <div className='Mcp_Server_Modal_Field'>
            <label htmlFor='mcp-secret'>{t('mcp.modal.secret')}</label>
            <Global_Input id='mcp-secret' type='password' value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={server?.hasSecret ? t('mcp.modal.secretKept') : t('mcp.modal.secretNone')} />
            <span className='Mcp_Server_Modal_Hint'>
              {t('mcp.modal.secretHint')}
              {server?.hasSecret && (
                <button type='button' className='Mcp_Server_Modal_Link' onClick={() => void removeSecret()} disabled={busy}>
                  {t('mcp.modal.secretRemove')}
                </button>
              )}
            </span>
          </div>
        )}

        <div className='Mcp_Server_Modal_Field'>
          <label htmlFor='mcp-instructions'>{t('mcp.modal.instructions')}</label>
          <textarea id='mcp-instructions' rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t('mcp.modal.instructionsPlaceholder')} />
          <span className='Mcp_Server_Modal_Hint'>{t('mcp.modal.instructionsHint')}</span>
        </div>

        <section className='Mcp_Server_Modal_Group'>
          <span className='Mcp_Server_Modal_Group_Title'>{t('mcp.modal.agents')}</span>
          <div className='Mcp_Server_Modal_Agents'>
            {agents.map((agent) => (
              <label key={agent.key} className='Mcp_Server_Modal_Check'>
                <input type='checkbox' checked={agentKeys.includes(agent.key)} onChange={(e) => setAgentKeys(toggle(agentKeys, agent.key, e.target.checked))} />
                <span>{agent.name}</span>
              </label>
            ))}
          </div>
        </section>

        <section className='Mcp_Server_Modal_Group'>
          <div className='Mcp_Server_Modal_Group_Head'>
            <span className='Mcp_Server_Modal_Group_Title'>{t('mcp.modal.tools')}</span>
            <button type='button' className='Mcp_Server_Modal_Test' onClick={() => void loadTools()} disabled={busy || !target}>
              {t('mcp.modal.test')}
            </button>
          </div>
          <span className='Mcp_Server_Modal_Hint'>{t('mcp.modal.toolsHint')}</span>
          {checkError && <p className='Mcp_Server_Modal_Error'>{checkError}</p>}
          {tools.length === 0 ? (
            <p className='Mcp_Server_Modal_Hint'>{t('mcp.modal.noTools')}</p>
          ) : (
            <ul className='Mcp_Server_Modal_Tools'>
              {tools.map((tool) => (
                <li key={tool.name}>
                  <label className='Mcp_Server_Modal_Check'>
                    <input type='checkbox' checked={allowedTools.includes(tool.name)} onChange={(e) => setAllowedTools(toggle(allowedTools, tool.name, e.target.checked))} />
                    <span className='Mcp_Server_Modal_Tool'>
                      <b>{tool.name}</b>
                      <small>{tool.description || '—'}</small>
                    </span>
                    <span className={`Mcp_Server_Modal_Kind${tool.readOnly ? ' read' : ''}`}>{t(tool.readOnly ? 'mcp.modal.reads' : 'mcp.modal.changes')}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {error && <p className='Mcp_Server_Modal_Error footer'>{error}</p>}

      <footer className='Mcp_Server_Modal_Actions'>
        {server && !builtin && (
          confirmRemove ? (
            <button type='button' className='Danger_Button' onClick={() => void removeServer()} disabled={busy}>
              {t('mcp.modal.removeConfirm')}
            </button>
          ) : (
            <button type='button' className='Cancel_Button' onClick={() => setConfirmRemove(true)} disabled={busy}>
              {t('mcp.modal.remove')}
            </button>
          )
        )}
        {server && (
          <button type='button' className='Cancel_Button' onClick={() => void save(!server.enabled)} disabled={busy}>
            {t(server.enabled ? 'mcp.modal.disable' : 'mcp.modal.enable')}
          </button>
        )}
        <span className='Mcp_Server_Modal_Spacer' />
        <button type='button' className='Cancel_Button' onClick={onClose} disabled={busy}>
          {t('common:actions.cancel')}
        </button>
        <button type='button' className='Save_Button' onClick={() => void save()} disabled={busy}>
          {t('mcp.modal.save')}
        </button>
      </footer>
    </Modal_Shell>
  );
};

export default Mcp_Server_Modal;
