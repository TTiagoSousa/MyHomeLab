import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import './Assistant.scss';
import { useAssistant } from '../../../Hooks/Assistant/useAssistant';
import { listenPendingAsks, pendingAsks } from '../../../Hooks/Assistant/pendingAsk';
import { useConversations } from '../../../Hooks/Assistant/useConversations';
import Assistant_Conversations from './Assistant_Conversations';
import { useAgents } from '../../../Hooks/Agent/useAgents';
import Assistant_Settings_Menu from './Assistant_Settings_Menu';
import { assistantSettingsPath } from '../../../Constants/assistantSettings';
import { useAiProviders } from '../../../Hooks/Ai/useAiProviders';
import { useAuth } from '../../../Contexts/Auth_Context';
import * as Icon from '../../../Imports/icons';
import Doc_Editor from '../../../Components/Doc_Editor/Doc_Editor';
import { chatMarkdown } from './chatMarkdown';
import { Assistant_Message_Files, Assistant_Pending_Files } from './Assistant_Files';
import { CHAT_FILE_ACCEPT, MAX_CHAT_FILES, chatFileProblem } from '../../../Hooks/Assistant/chatFiles';
import { useAlert } from '../../../Contexts/Alert_Context';
import { useDocProposals } from '../../../Hooks/Docs/useDocProposals';
import Doc_Proposal_Card from '../Docs/Doc_Proposal_Card';
import Chat_Approval_Card from './Chat_Approval_Card';
import Assistant_Memory_Note from './Assistant_Memory_Note';
import Assistant_Heard from './Assistant_Heard';
import { useChatApprovals } from '../../../Hooks/Assistant/useChatApprovals';
import { useChatTurn } from '../../../Hooks/Assistant/useChatTurn';
import { useChatPermissions } from '../../../Hooks/Assistant/useChatPermissions';
import { dateLocale } from '../../../i18n';
import type { Chat_Step } from '../../../Hooks/Assistant/chatStepTypes';
import Assistant_Steps from './Assistant_Steps';
import '../Docs/Doc_Proposals.scss';


const actionLine = (action: string) => action.replace(/^([^:]+): /, '$1 → ');

const NEW = 'new';

const workingSteps = (steps: Chat_Step[]) => {
  const lastTool = steps.map((step) => step.kind).lastIndexOf('tool');
  return steps.filter((step, index) => step.kind === 'tool' || index < lastTool);
};

const Assistant = () => {
  const { t } = useTranslation('assistant');
  const [searchParams, setSearchParams] = useSearchParams();
  const { conversations, hasMore, fetchConversations, showMore, renameConversation, deleteConversation } = useConversations();
  const requested = searchParams.get('c');
  const activeId = requested && requested !== NEW ? requested : null;
  const [sideOpen, setSideOpen] = useState(false);

  const openConversation = (id: string) => {
    setSearchParams({ c: id });
    setSideOpen(false);
  };

  const startConversation = () => {
    setSearchParams({ c: NEW });
    setSideOpen(false);
  };

  const { messages, loading, sendMessage, continueAfterCard } = useAssistant(activeId, (id) => {
    if (id !== activeId) setSearchParams({ c: id }, { replace: true });
    fetchConversations();
  });

  const { proposals, busyId, fetchProposals, approveProposal, rejectProposal } = useDocProposals(activeId);
  const { approvals, busyId: approvalBusyId, fetchApprovals, approveApproval, rejectApproval } = useChatApprovals(activeId);
  const { turn, steps, stopping, stopTurn } = useChatTurn(activeId, loading);
  const { mode, autoUntil, allow, setMode, forgetRules } = useChatPermissions(activeId, messages.length + (turn?.mode === 'auto' ? 1000 : 0));

  const waitingIds = steps.filter((step) => step.status === 'waiting' && step.approvalId).map((step) => step.approvalId as string);

  useEffect(() => {
    if (waitingIds.some((id) => !approvals.some((approval) => approval.id === id))) fetchApprovals();
  }, [waitingIds.join(',')]);

  useEffect(() => {
    if (!loading) {
      fetchProposals();
      fetchApprovals();
    }
  }, [messages.length, loading]);

  useEffect(() => {
    if (!requested) setSearchParams({ c: pendingAsks().find((ask) => !ask.done)?.conversationId ?? NEW }, { replace: true });
  }, [requested]);

  const [running, setRunning] = useState(pendingAsks().filter((ask) => !ask.done));

  useEffect(
    () =>
      listenPendingAsks((ask) => {
        if (ask.done) fetchConversations();
        setRunning(pendingAsks().filter((item) => !item.done));
      }),
    [activeId],
  );

  const removeConversation = async (id: string) => {
    if ((await deleteConversation(id)) && id === activeId) startConversation();
  };

  const activeConversation = conversations.find((conversation) => conversation.id === activeId);
  const activeTitle = activeConversation?.title;
  const { agents, live } = useAgents();
  const { providers, loading: loadingProviders } = useAiProviders();
  const { username } = useAuth();
  const navigate = useNavigate();

  const noKey = !loadingProviders && providers.length === 0;

  const [input, setInput] = useState(() => sessionStorage.getItem('assistant:ask') ?? '');

  useEffect(() => {
    sessionStorage.removeItem('assistant:ask');
  }, []);
  const [attached, setAttached] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const { setAlert } = useAlert();

  const convoRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addFiles = (incoming: File[]) => {
    if (!incoming.length || noKey) return;
    const problem = incoming.map(chatFileProblem).find(Boolean);
    const accepted = incoming.filter((file) => !chatFileProblem(file));
    const room = MAX_CHAT_FILES - attached.length;
    if (problem) setAlert({ open: true, message: problem, type: 'error' });
    else if (accepted.length > room) setAlert({ open: true, message: t('files.tooMany', { count: MAX_CHAT_FILES }), type: 'error' });
    if (room > 0) setAttached([...attached, ...accepted.slice(0, room)]);
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  const scrolledRef = useRef({ id: '', count: 0 });

  useEffect(() => {
    const convo = convoRef.current;
    if (!convo) return;
    const id = activeId ?? NEW;
    const previous = scrolledRef.current;
    const growing = previous.id === id && previous.count > 0 && messages.length - previous.count <= 2;
    scrolledRef.current = { id, count: messages.length };
    convo.scrollTo({ top: convo.scrollHeight, behavior: growing ? 'smooth' : 'instant' });
  }, [messages, loading]);

  useEffect(() => {
    const convo = convoRef.current;
    if (convo && convo.scrollHeight - convo.scrollTop - convo.clientHeight < 200) convo.scrollTo({ top: convo.scrollHeight });
  }, [steps]);

  const approveAndContinue = async (id: string, remember = false) => {
    const done = await approveApproval(id, remember);
    if (done && done.status !== 'REJECTED') continueAfterCard(id);
  };

  const approvalActions = {
    approvals,
    busyId: approvalBusyId,
    onApprove: (id: string) => void approveAndContinue(id),
    onApproveAlways: (id: string) => void approveAndContinue(id, true),
    onReject: (id: string) => void rejectApproval(id),
  };

  const inlineApprovals = new Set(steps.map((step) => step.approvalId).filter(Boolean));

  const handleSend = (text: string) => {
    if ((!text.trim() && !attached.length) || noKey) return;
    if (loading && attached.length) {
      setAlert({ open: true, message: t('conversation.filesWhileWorking'), type: 'error' });
      return;
    }
    sendMessage(text, attached);
    setInput('');
    setAttached([]);
    if (inputRef.current) inputRef.current.style.height = '25px';
  };

  const working = agents.filter((agent) => agent.status === 'ACTIVE');
  const busyCount = working.length;
  const mcpsInUse = [...new Set(working.map((agent) => agent.mcp).filter((name): name is string => Boolean(name)))];
  const apisInUse = [...new Set(working.map((agent) => agent.api).filter((name): name is string => Boolean(name)))];
  const enginesInUse = [...new Set(working.map((agent) => agent.engine).filter((engine): engine is 'CLAUDE_API' | 'CLAUDE_CODE' => Boolean(engine)))];
  const inUse = [
    ...enginesInUse.map((engine) => t(`engineInUse.${engine}`)),
    ...mcpsInUse.map((name) => t('mcpInUse', { name })),
    ...apisInUse.map((name) => t('apiInUse', { name })),
  ];

  const thinkingText = (() => {
    if (stopping) return t('turn.stopping');
    if (turn?.running && turn.queued) {
      return turn.busyWith?.length
        ? t('turn.queuedBehind', { position: turn.position ?? 1, busyWith: turn.busyWith.join(', ') })
        : t('turn.queued', { position: turn.position ?? 1 });
    }
    if (steps.length) return t('steps.working');
    const lastAction = turn?.actions?.[turn.actions.length - 1];
    if (lastAction) return t('turn.working', { action: actionLine(lastAction) });
    return t('now.thinking');
  })();

  return (
    <div className='Assistant'>

      <header className='Assistant_Top'>
        <div className='Assistant_Brand'>
          <span className='Assistant_Brand_mark'>
            <svg viewBox='0 0 40 40' aria-hidden='true'>
              <circle cx='20' cy='20' r='18' fill='none' stroke='var(--accent-deep)' strokeWidth='1' />
              <circle cx='20' cy='20' r='13' fill='none' stroke='var(--accent)' strokeWidth='1'
                      strokeDasharray='30 12' opacity='.85' />
              <circle cx='20' cy='20' r='6.5' fill='var(--accent)' opacity='.22' />
              <circle cx='20' cy='20' r='3.4' fill='var(--accent-bright)' />
            </svg>
          </span>

          <span className='Assistant_Brand_text'>
            <span className='Assistant_Brand_name'>JARVIS</span>
            <span className='Assistant_Brand_sub'>home · lab</span>
          </span>
        </div>

        <div className='Assistant_Readout'>
          <div className='Assistant_Stat'>
            <span className='Assistant_Stat_key'>{t('header.status')}</span>
            <span className='Assistant_Stat_val live'>{loading ? t('header.processing') : t('header.listening')}</span>
          </div>
          <div className='Assistant_Stat'>
            <span className='Assistant_Stat_key'>{t('header.working')}</span>
            <span className='Assistant_Stat_val'>{busyCount} / {agents.length}</span>
          </div>
          <div className='Assistant_Stat'>
            <span className='Assistant_Stat_key'>{t('header.realtime')}</span>
            <span className={`Assistant_Stat_val${live ? ' live' : ''}`}>
              {live ? t('header.connected') : t('header.down')}
            </span>
          </div>

          <Assistant_Settings_Menu />

          <button className='Assistant_New' onClick={() => navigate('/MyHomeLab/Assistant/Workflow')} type='button'>
            <Icon.Agents />
            <span>{t('header.workflow')}</span>
          </button>

          <button className='Assistant_New Assistant_Side_toggle' onClick={() => setSideOpen(!sideOpen)} type='button'>
            <Icon.Chat />
            <span>{t('conversations.title')}</span>
          </button>

          <button className='Assistant_New' onClick={startConversation} type='button'>
            <Icon.Plus />
            <span>{t('header.newConversation')}</span>
          </button>
        </div>
      </header>

      <div className='Assistant_Grid'>

        <Assistant_Conversations
          conversations={conversations}
          activeId={activeId}
          open={sideOpen}
          onSelect={openConversation}
          onNew={startConversation}
          onRename={renameConversation}
          onDelete={(id) => void removeConversation(id)}
          answeringIds={running.map((ask) => ask.conversationId)}
          hasMore={hasMore}
          onShowMore={() => void showMore()}
        />

        <section
          className='Assistant_Frame'
          onDragOver={(e) => {
            if (!hasFiles(e) || noKey) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={(e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            setDragging(false);
            addFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {dragging && (
            <div className='Assistant_Drop'>
              <Icon.Paperclip />
              <span className='Assistant_Drop_title'>{t('files.drop')}</span>
              <span className='Assistant_Drop_hint'>{t('files.dropHint')}</span>
            </div>
          )}
          <div className='Assistant_Frame_head'>
            <span className='Assistant_Frame_title'>{activeTitle ?? t('conversations.new')}</span>
            {activeConversation?.taskId ? (
              <button type='button' className='Assistant_Frame_task' onClick={() => navigate(`/MyHomeLab/Projects/${activeConversation.taskId}`)}>
                {t('conversation.openTask', { key: activeConversation.taskKey })}
              </button>
            ) : (
              <span className='Assistant_Frame_meta'>{t('conversation.meta')}</span>
            )}
          </div>

          <div className='Assistant_Convo' ref={convoRef}>
            {noKey && (
              <div className='Assistant_NoKey'>
                <span className='Assistant_NoKey_title'>{t('noKey.title')}</span>
                <span className='Assistant_NoKey_text'>{t('noKey.text')}</span>
                <button type='button' onClick={() => navigate(assistantSettingsPath('ai'))}>
                  {t('noKey.action')}
                </button>
              </div>
            )}

            {messages.length === 0 && !loading && !noKey && (
              <div className='Assistant_Empty'>
                <span className='Assistant_Empty_title'>{t('conversation.emptyTitle')}</span>
                <span className='Assistant_Empty_hint'>
                  {t('conversation.emptyHint')}
                </span>
              </div>
            )}

            {messages.map((message) => (
              <div className={`Assistant_Msg ${message.role === 'user' ? 'me' : 'ai'}`} key={message.id}>
                <span className='Assistant_Msg_who'>
                  {message.role === 'user' ? (username ?? t('conversation.you')) : 'Jarvis'}
                </span>
                {message.role === 'user' && message.files && message.files.length > 0 && <Assistant_Message_Files files={message.files} />}
                {message.role !== 'user' && message.steps && message.steps.length > 0 && <Assistant_Steps steps={workingSteps(message.steps)} />}
                {message.role === 'user' ? (
                  message.text && <div className='Assistant_Msg_text'>{message.text}</div>
                ) : (
                  <div className='Assistant_Msg_text rich'>
                    <Doc_Editor value={chatMarkdown(message.text)} />
                  </div>
                )}
                {message.role === 'user' && loading && <Assistant_Heard seenBy={turn?.messages?.find((heard) => heard.id === message.id)?.seenBy} />}
                {message.role !== 'user' && message.files && message.files.length > 0 && <Assistant_Message_Files files={message.files} />}
                {message.memoryNote && <Assistant_Memory_Note note={message.memoryNote} />}
                {message.role !== 'user' && !message.steps?.length && message.actions && message.actions.length > 0 && (
                  <details className='Assistant_Msg_actions'>
                    <summary>{t('conversation.actionsDone', { count: message.actions.length })}</summary>
                    <ul>
                      {message.actions.map((action, index) => (
                        <li key={index}>{actionLine(action)}</li>
                      ))}
                    </ul>
                  </details>
                )}
                {message.docsUsed && message.docsUsed.length > 0 && (
                  <div className='Assistant_Msg_docs'>
                    <span>{t('conversation.docsUsed')}</span>
                    {message.docsUsed.map((doc) => (
                      <button key={doc.id} type='button' onClick={() => navigate(`/MyHomeLab/Docs/${doc.id}`)}>
                        {doc.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {proposals.map((proposal) => (
              <section key={proposal.id} className='Assistant_Proposal'>
                <span className='Assistant_Proposal_label'>{t('conversation.proposal')}</span>
                <Doc_Proposal_Card
                  proposal={proposal}
                  busy={busyId === proposal.id}
                  onApprove={(content) => void approveProposal(proposal.id, content)}
                  onReject={() => void rejectProposal(proposal.id)}
                />
                <span className='Assistant_Proposal_hint'>{t('conversation.proposalHint')}</span>
              </section>
            ))}

            {approvals.filter((approval) => !inlineApprovals.has(approval.id)).map((approval) => (
              <section key={approval.id} className='Assistant_Proposal'>
                <span className='Assistant_Proposal_label'>{t('approvals.label')}</span>
                <Chat_Approval_Card
                  approval={approval}
                  busy={approvalBusyId === approval.id}
                  onApprove={() => void approveAndContinue(approval.id)}
                  onApproveAlways={() => void approveAndContinue(approval.id, true)}
                  onReject={() => void rejectApproval(approval.id)}
                />
                <span className='Assistant_Proposal_hint'>{t('conversation.approvalHint')}</span>
              </section>
            ))}

            {loading && steps.length > 0 && (
              <div className='Assistant_Msg ai Assistant_Live'>
                <span className='Assistant_Msg_who'>Jarvis</span>
                <Assistant_Steps steps={steps} live actions={approvalActions} />
              </div>
            )}

            {loading && (
              <div className='Assistant_Thinking'>
                <span className='Assistant_Dots'><i /><i /><i /></span>
                <span>{thinkingText}</span>
              </div>
            )}
          </div>

          <div className='Assistant_Compose'>
            {activeId && (
              <div className='Assistant_Mode' role='group' aria-label={t('mode.label')}>
                <span className='Assistant_Mode_label'>{t('mode.label')}</span>
                {(['ask', 'auto'] as const).map((option) => (
                  <button
                    key={option}
                    type='button'
                    className={mode === option ? 'active' : undefined}
                    aria-pressed={mode === option}
                    title={t(`mode.${option}Hint`)}
                    onClick={() => void setMode(option)}
                  >
                    {t(`mode.${option}`)}
                  </button>
                ))}
                {mode === 'auto' && autoUntil && (
                  <span className='Assistant_Mode_until' role='status' title={t('mode.autoUntilHint')}>
                    {t('mode.autoUntil')} {new Date(autoUntil).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
                {allow.length > 0 && (
                  <button type='button' className='Assistant_Mode_rules' title={t('mode.rulesHint')} onClick={() => void forgetRules()}>
                    {t('mode.rules', { count: allow.length })}
                  </button>
                )}
              </div>
            )}
            {inUse.length > 0 && (
              <div className='Assistant_Mcps' aria-live='polite'>
                {inUse.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            )}

            <Assistant_Pending_Files files={attached} onRemove={(index) => setAttached(attached.filter((_, at) => at !== index))} />

            <div className='Assistant_Bar'>
              <input
                ref={fileInputRef}
                type='file'
                multiple
                hidden
                accept={CHAT_FILE_ACCEPT}
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
              />
              <button
                type='button'
                className='Assistant_Attach'
                onClick={() => fileInputRef.current?.click()}
                disabled={noKey || attached.length >= MAX_CHAT_FILES}
                aria-label={t('files.attach')}
                title={t('files.attach')}
              >
                <Icon.Paperclip />
              </button>
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                disabled={noKey}
                placeholder={loading ? t('conversation.placeholderWorking') : t('conversation.placeholder')}
                aria-label={t('conversation.inputLabel')}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = '25px';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 108)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend(input);
                  }
                }}
                onPaste={(e) => {
                  const pasted = Array.from(e.clipboardData.files);
                  if (!pasted.length) return;
                  e.preventDefault();
                  addFiles(pasted);
                }}
              />

              {loading && !input.trim() ? (
                <button
                  type='button'
                  className='Assistant_Send Assistant_Stop'
                  onClick={() => void stopTurn()}
                  disabled={stopping || !activeId}
                  aria-label={t('conversation.stop')}
                  title={t('conversation.stop')}
                >
                  <Icon.Stop />
                </button>
              ) : (
                <button
                  type='button'
                  className='Assistant_Send'
                  onClick={() => handleSend(input)}
                  disabled={noKey || (!input.trim() && !attached.length)}
                  aria-label={t('conversation.send')}
                >
                  <Icon.Send />
                </button>
              )}
            </div>
          </div>
        </section>

      </div>

    </div>
  );
};

export default Assistant;
