import './Mcp_Server_Modal.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import { useAgents } from '../../../Hooks/Agent/useAgents';
import { useMcpServerActions, type McpServer, type McpTool } from '../../../Hooks/McpServers/useMcpServers';
import Modal_Shell from '../Modal_Shell/Modal_Shell';

interface Mcp_Server_Modal_Props {
  server: McpServer | null;
  onClose: () => void;
  onSaved: () => void;
}

const Mcp_Server_Modal = ({ server, onClose, onSaved }: Mcp_Server_Modal_Props) => {
  const { t } = useTranslation('addons');
  const { agents } = useAgents();
  const { busy, error, setError, probe, create, update, test, remove } = useMcpServerActions();
  const builtin = Boolean(server?.builtin);
  const fixedUrl = builtin && !server?.selfHosted;
  const [name, setName] = useState(server?.name ?? '');
  const [url, setUrl] = useState(server?.url ?? '');
  const [secret, setSecret] = useState('');
  const [instructions, setInstructions] = useState(server?.instructions ?? '');
  const [agentKeys, setAgentKeys] = useState<string[]>(server?.agentKeys ?? []);
  const [tools, setTools] = useState<McpTool[]>(server?.tools ?? []);
  const [allowedTools, setAllowedTools] = useState<string[]>(server?.allowedTools ?? []);
  const [checkError, setCheckError] = useState(server?.lastError ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const toggle = (list: string[], value: string, on: boolean) => (on ? [...new Set([...list, value])] : list.filter((item) => item !== value));

  const loadTools = async () => {
    if (server && !secret && url.trim() === server.url) {
      const tested = await test(server.id);
      if (!tested) return;
      setTools(tested.tools);
      setAllowedTools((current) => current.filter((item) => tested.tools.some((tool) => tool.name === item)));
      setCheckError(tested.lastError ?? '');
      return;
    }
    const found = await probe(url.trim(), secret.trim());
    if (!found) return;
    setTools(found);
    setCheckError('');
    if (!server || !server.tools.length) setAllowedTools(found.filter((tool) => tool.readOnly).map((tool) => tool.name));
  };

  const save = async (enabled?: boolean) => {
    if (!name.trim() || !url.trim()) {
      setError(t('mcp.modal.required'));
      return;
    }
    const input = {
      ...(builtin ? {} : { name: name.trim() }),
      ...(fixedUrl ? {} : { url: url.trim() }),
      ...(secret.trim() ? { secret: secret.trim() } : {}),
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
        <div className='Mcp_Server_Modal_Row'>
          <div className='Mcp_Server_Modal_Field'>
            <label htmlFor='mcp-name'>{t('mcp.modal.name')}</label>
            <Global_Input id='mcp-name' value={name} onChange={(e) => setName(e.target.value)} placeholder='Kiwi.com' disabled={builtin} />
          </div>
          <div className='Mcp_Server_Modal_Field grow'>
            <label htmlFor='mcp-url'>{t('mcp.modal.url')}</label>
            <Global_Input id='mcp-url' value={url} onChange={(e) => setUrl(e.target.value)} placeholder={server?.selfHosted ? 'http://192.168.1.50:8000/mcp' : 'https://mcp.example.com/mcp'} disabled={fixedUrl} />
          </div>
        </div>
        {server?.selfHosted && <p className='Mcp_Server_Modal_Hint'>{t(`mcp.selfHosted.${server.builtin}`)}</p>}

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
            <button type='button' className='Mcp_Server_Modal_Test' onClick={() => void loadTools()} disabled={busy || !url.trim()}>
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
