import './Mail.scss';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import Empty_State from '../../../Components/Empty_State/Empty_State';
import { useConnectedAccounts } from '../../../Hooks/ConnectedAccount/useConnectedAccounts';
import { useMailLabels } from '../../../Hooks/Mail/useMailLabels';
import { useMailLabelCounts } from '../../../Hooks/Mail/useMailLabelCounts';
import { useMailOverview } from '../../../Hooks/Mail/useMailOverview';
import { useMailThreads } from '../../../Hooks/Mail/useMailThreads';
import { useMailThread } from '../../../Hooks/Mail/useMailThread';
import { useMailActions } from '../../../Hooks/Mail/useMailActions';
import type { ComposeDraft, MailAction, MailLabel, MailMessage, MailThreadItem } from '../../../Hooks/Mail/mailTypes';
import Mail_Sidebar, { type Sidebar_Label } from './Mail_Sidebar';
import Mail_Overview from './Mail_Overview';
import Mail_List from './Mail_List';
import Mail_Reader from './Mail_Reader';
import Mail_Composer from './Mail_Composer';
import Mail_Label_Editor from './Mail_Label_Editor';
import Mail_Label_Picker from './Mail_Label_Picker';
import { ACCOUNT_TONES, emptyDraft, forwardDraft, parseAddress, replyDraft, threadKey } from './mailFormat';

const FOLDERS = ['INBOX', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFT', 'ALL', 'SPAM', 'TRASH'];
const MOVES: MailAction[] = ['archive', 'inbox', 'trash', 'untrash', 'spam', 'notSpam'];
const ASK_KEY = 'assistant:ask';

const todayQuery = () => {
  const now = new Date();
  return `after:${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
};

const Mail = () => {
  const { t } = useTranslation('mail');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const accountFilter = params.get('account') ?? '';
  const folder = params.get('folder') ?? (params.get('name') ? '' : 'INBOX');
  const labelName = params.get('name') ?? '';
  const query = params.get('q') ?? '';
  const [openAccount, openThread] = (params.get('open') ?? '').split(':');
  const openKey = openAccount && openThread ? threadKey(openAccount, openThread) : '';

  const { connectedAccounts, loading: loadingAccounts } = useConnectedAccounts('GMAIL');
  const accounts = connectedAccounts.filter((account) => account.isActive).map((account) => ({ id: account.id, email: account.emailAddress ?? '' }));
  const { accounts: rawLabels, loading: loadingLabels, fetchLabels } = useMailLabels();
  const { counts, fetchCounts, resetCounts } = useMailLabelCounts();
  const visibleTargets = useRef<{ accountId: string; id: string }[]>([]);
  const accountLabels = rawLabels.map((item) => ({
    ...item,
    labels: item.labels.map((label) => {
      const count = counts[`${item.accountId}:${label.id}`];
      return count ? { ...label, threadsTotal: count.threadsTotal, threadsUnread: count.threadsUnread } : label;
    }),
  }));
  const { overview, fetchOverview } = useMailOverview(accountFilter);
  const { threads, loading, loadingMore, error, accountErrors, hasMore, fetchThreads, loadMore, patchThreads } = useMailThreads({
    accountId: accountFilter,
    labelId: folder,
    labelName,
    q: query,
  });
  const { thread, loading: loadingThread, error: threadError, fetchThread } = useMailThread(openAccount ?? '', openThread ?? '');
  const { busy, sending, modify, send, saveLabel, createLabelFor, deleteLabel, download } = useMailActions();

  const [search, setSearch] = useState(query);
  const [selected, setSelected] = useState<string[]>([]);
  const [compose, setCompose] = useState<ComposeDraft | null>(null);
  const [labelEditor, setLabelEditor] = useState<{ accountId: string; label: MailLabel | null } | null>(null);
  const [picker, setPicker] = useState<{ targets: { accountId: string; threadId: string }[]; current: string[][] } | null>(null);

  useEffect(() => setSearch(query), [query]);
  useEffect(() => setSelected([]), [accountFilter, folder, labelName, query]);

  useEffect(() => {
    if (thread) patchThreads([threadKey(thread.accountId, thread.id)], (item) => ({ ...item, unread: false, labelIds: item.labelIds.filter((id) => id !== 'UNREAD') }));
  }, [thread?.id]);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next);
  };

  const singleAccount = accountFilter || (accounts.length === 1 ? accounts[0].id : '');
  const multiAccount = accounts.length > 1 && !accountFilter;
  const visible = accountLabels.filter((item) => !accountFilter || item.accountId === accountFilter);
  const labelsFor = (accountId: string) => accountLabels.find((item) => item.accountId === accountId)?.labels ?? [];
  const accountEmail = (accountId: string) => accounts.find((account) => account.id === accountId)?.email ?? '';
  const accountTone = (accountId: string) => {
    if (!multiAccount) return null;
    const index = accounts.findIndex((account) => account.id === accountId);
    return ACCOUNT_TONES[Math.max(index, 0) % ACCOUNT_TONES.length];
  };

  const sum = (id: string, field: 'threadsUnread' | 'threadsTotal') =>
    visible.reduce((total, item) => total + (item.labels.find((label) => label.id === id)?.[field] ?? 0), 0);
  const folderCounts = { INBOX: sum('INBOX', 'threadsUnread'), DRAFT: sum('DRAFT', 'threadsTotal'), SPAM: sum('SPAM', 'threadsUnread') };

  const addUnread = (left: number | null, right: number | null) => (left === null && right === null ? null : (left ?? 0) + (right ?? 0));

  const sidebarLabels: Sidebar_Label[] = multiAccount
    ? accountLabels.flatMap((item) =>
        item.labels
          .filter((label) => label.type === 'user')
          .map((label) => ({
            key: `label:${item.accountId}:${label.id}`,
            name: `${item.email || accountEmail(item.accountId)}/${label.name}`,
            color: label.color,
            unread: label.threadsUnread,
            label,
            accountId: item.accountId,
            targets: [{ accountId: item.accountId, id: label.id }],
          })),
      )
    : singleAccount
    ? labelsFor(singleAccount)
        .filter((label) => label.type === 'user')
        .map((label) => ({ key: `label:${label.id}`, name: label.name, color: label.color, unread: label.threadsUnread, label, accountId: singleAccount, targets: [{ accountId: singleAccount, id: label.id }] }))
    : Object.values(
        visible
          .flatMap((item) => item.labels.filter((label) => label.type === 'user').map((label) => ({ accountId: item.accountId, label })))
          .reduce<Record<string, Sidebar_Label>>((merged, { accountId, label }) => {
            const key = `name:${label.name.toLowerCase()}`;
            const known = merged[key];
            merged[key] = known
              ? { ...known, unread: addUnread(known.unread, label.threadsUnread), color: known.color ?? label.color, targets: [...known.targets, { accountId, id: label.id }] }
              : { key, name: label.name, color: label.color, unread: label.threadsUnread, label: null, accountId: null, targets: [{ accountId, id: label.id }] };
            return merged;
          }, {}),
      ).sort((left, right) => left.name.localeCompare(right.name));

  const busiestLabels = sidebarLabels
    .filter((item) => (item.unread ?? 0) > 0)
    .sort((left, right) => (right.unread ?? 0) - (left.unread ?? 0))
    .slice(0, 5);

  const showVisibleCounts = (targets: { accountId: string; id: string }[]) => {
    visibleTargets.current = targets;
    void fetchCounts(targets);
  };

  const refreshCounts = (accountIds?: string[]) => {
    resetCounts(accountIds);
    void fetchCounts(visibleTargets.current);
  };

  const openLabel = (item: Sidebar_Label) => {
    if (item.label && multiAccount && item.accountId) update({ account: item.accountId, folder: item.label.id, name: '', q: '', open: '' });
    else if (item.label) update({ folder: item.label.id, name: '', q: '', open: '' });
    else update({ folder: '', name: item.name, q: '', open: '' });
  };

  const activeKey = labelName ? `name:${labelName.toLowerCase()}` : FOLDERS.includes(folder) ? `folder:${folder}` : `label:${folder}`;
  const listFolder = FOLDERS.includes(folder) ? folder : 'LABEL';

  const refreshAll = () => {
    void fetchThreads();
    void fetchLabels();
    void fetchOverview();
    refreshCounts();
  };

  const openItem = (item: MailThreadItem) => update({ open: `${item.accountId}:${item.id}` });

  const openNeighbour = (step: number) => {
    const index = threads.findIndex((item) => threadKey(item.accountId, item.id) === openKey);
    const next = threads[index < 0 ? 0 : index + step];
    if (next) openItem(next);
  };

  const runAction = async (targets: { accountId: string; threadId: string }[], action: MailAction, labels: { add?: string[]; remove?: string[] } = {}) => {
    const ok = await modify(targets, action, labels);
    if (!ok) return false;
    const keys = targets.map((target) => threadKey(target.accountId, target.threadId));
    if (MOVES.includes(action)) {
      if (keys.includes(openKey)) {
        const index = threads.findIndex((item) => threadKey(item.accountId, item.id) === openKey);
        const next = threads.slice(index + 1).find((item) => !keys.includes(threadKey(item.accountId, item.id)));
        update({ open: next ? `${next.accountId}:${next.id}` : '' });
      }
      patchThreads(keys, () => null);
      setSelected([]);
    } else {
      patchThreads(keys, (item) => {
        const labelIds = new Set(item.labelIds);
        if (action === 'read') labelIds.delete('UNREAD');
        if (action === 'unread') labelIds.add('UNREAD');
        if (action === 'star') labelIds.add('STARRED');
        if (action === 'unstar') labelIds.delete('STARRED');
        labels.add?.forEach((id) => labelIds.add(id));
        labels.remove?.forEach((id) => labelIds.delete(id));
        return { ...item, labelIds: [...labelIds], unread: labelIds.has('UNREAD'), starred: labelIds.has('STARRED') };
      });
      if (keys.includes(openKey)) void fetchThread();
      if (action === 'unread' && keys.includes(openKey)) update({ open: '' });
    }
    void fetchLabels();
    void fetchOverview();
    refreshCounts([...new Set(targets.map((target) => target.accountId))]);
    return true;
  };

  const selectedTargets = () =>
    threads.filter((item) => selected.includes(threadKey(item.accountId, item.id))).map((item) => ({ accountId: item.accountId, threadId: item.id }));

  const userLabelsFor = (accountId: string) => labelsFor(accountId).filter((label) => label.type === 'user');
  const labelKey = (name: string) => name.toLowerCase();

  const openLabelPicker = (targets: { accountId: string; threadId: string }[], current: string[][]) => {
    const currentNames = current.map((labelIds, index) =>
      userLabelsFor(targets[index]?.accountId ?? '')
        .filter((label) => labelIds.includes(label.id))
        .map((label) => labelKey(label.name)),
    );
    setPicker({ targets, current: currentNames });
  };

  const pickerLabels = (targets: { accountId: string; threadId: string }[]) =>
    Object.values(
      [...new Set(targets.map((target) => target.accountId))]
        .flatMap(userLabelsFor)
        .reduce<Record<string, MailLabel>>((merged, label) => {
          const key = labelKey(label.name);
          merged[key] ??= { ...label, id: key };
          return merged;
        }, {}),
    ).sort((left, right) => left.name.localeCompare(right.name));

  const applyLabels = async (targets: { accountId: string; threadId: string }[], add: string[], remove: string[]) => {
    const names = Object.fromEntries(pickerLabels(targets).map((label) => [label.id, label.name]));
    let ok = true;
    for (const accountId of [...new Set(targets.map((target) => target.accountId))]) {
      const own = userLabelsFor(accountId);
      const idOf = (key: string) => own.find((label) => labelKey(label.name) === key)?.id ?? null;
      const addIds: string[] = [];
      for (const key of add) {
        const id = idOf(key) ?? (await createLabelFor(accountId, names[key] ?? key));
        if (id) addIds.push(id);
        else ok = false;
      }
      const removeIds = remove.map(idOf).filter((id): id is string => Boolean(id));
      if (!addIds.length && !removeIds.length) continue;
      const done = await runAction(
        targets.filter((target) => target.accountId === accountId),
        'labels',
        { add: addIds, remove: removeIds },
      );
      ok = ok && done;
    }
    return ok;
  };

  const openThreadTarget = thread ? [{ accountId: thread.accountId, threadId: thread.id }] : [];

  const askJarvis = () => {
    if (!thread) return;
    const last = thread.messages[thread.messages.length - 1];
    sessionStorage.setItem(
      ASK_KEY,
      t('reader.jarvisPrompt', { subject: thread.subject || t('reader.noSubject'), from: last ? parseAddress(last.from).name : '', account: thread.email, threadId: thread.id }),
    );
    navigate('/MyHomeLab/Assistant?c=new');
  };

  const startReply = (message: MailMessage, all: boolean) => thread && setCompose(replyDraft(thread, message, all));
  const startForward = (message: MailMessage) => thread && setCompose(forwardDraft(thread, message));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (compose || labelEditor || picker || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (event.key === 'j') openNeighbour(1);
      else if (event.key === 'k') openNeighbour(-1);
      else if (event.key === 'Escape' && openKey) update({ open: '' });
      else if (thread && event.key === 'e') void runAction(openThreadTarget, thread.labelIds.includes('INBOX') ? 'archive' : 'inbox');
      else if (thread && event.key === '#') void runAction(openThreadTarget, 'trash');
      else if (thread && event.key === 'r') startReply(thread.messages[thread.messages.length - 1], false);
      else if (event.key === 'c') setCompose(emptyDraft(singleAccount || accounts[0]?.id || ''));
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const suggestions = [...new Set(threads.map((item) => (item.from && item.fromEmail && item.from !== item.fromEmail ? `${item.from} <${item.fromEmail}>` : item.fromEmail)).filter(Boolean))];

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim(), open: '' });
  };

  if (!loadingAccounts && !accounts.length) {
    return (
      <div className='Mail'>
        <header>
          <div className='Right_Side'>
            <span>{t('title')}</span>
          </div>
        </header>
        <Empty_State title={t('noAccounts.title')} text={t('noAccounts.text')} actionLabel={t('noAccounts.connect')} onAction={() => navigate('/MyHomeLab/Apps/Gmail')} />
      </div>
    );
  }

  return (
    <div className={`Mail${openKey ? ' with_reader' : ''}${multiAccount ? ' all_accounts' : ''}`}>
      <header>
        <div className='Right_Side'>
          <span>{t('title')}</span>
        </div>
        <div className='Left_Side'>
          <button type='button' className='Mail_Header_Button' onClick={refreshAll} title={t('refresh')}>
            <Icon.Refresh />
            <span>{t('refresh')}</span>
          </button>
          <button type='button' className='Mail_Header_Button' onClick={() => navigate('/MyHomeLab/Apps/Gmail/Rules')}>
            <Icon.Settings />
            <span>{t('rules')}</span>
          </button>
          <button type='button' className='Mail_Header_Button primary' onClick={() => setCompose(emptyDraft(singleAccount || accounts[0]?.id || ''))} disabled={!accounts.length}>
            <Icon.Pencil />
            <span>{t('composeButton')}</span>
          </button>
        </div>
      </header>

      <div className='Mail_Top'>
        <form className='Mail_Search' onSubmit={submitSearch} role='search'>
          <Icon.Search />
          <input type='search' value={search} placeholder={t('search')} aria-label={t('search')} onChange={(event) => setSearch(event.target.value)} />
          {query && (
            <button type='button' onClick={() => update({ q: '' })} aria-label={t('clearSearch')} title={t('clearSearch')}>
              <Icon.Close />
            </button>
          )}
        </form>
        {accounts.length > 1 && (
          <select className='Mail_Account_Filter' value={accountFilter} aria-label={t('accountFilter')} onChange={(event) => update({ account: event.target.value, open: '', name: '', folder: FOLDERS.includes(folder) ? folder : '' })}>
            <option value=''>{t('allAccounts')}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.email}</option>
            ))}
          </select>
        )}
      </div>

      <Mail_Overview
        overview={overview}
        labels={busiestLabels}
        activeKey={activeKey}
        query={query}
        onUnread={() => update({ folder: 'INBOX', name: '', q: 'is:unread', open: '' })}
        onToday={() => update({ folder: 'INBOX', name: '', q: todayQuery(), open: '' })}
        onStarred={() => update({ folder: 'STARRED', name: '', q: '', open: '' })}
        onLabel={openLabel}
      />

      <div className='Mail_Layout'>
        <Mail_Sidebar
          folderCounts={folderCounts}
          labels={sidebarLabels}
          loading={loadingLabels}
          activeKey={activeKey}
          onFolder={(id) => update({ folder: id, name: '', open: '' })}
          onLabel={openLabel}
          onVisible={showVisibleCounts}
          onNewLabel={() => setLabelEditor({ accountId: singleAccount || accounts[0]?.id || '', label: null })}
          onEditLabel={(item) => item.label && item.accountId && setLabelEditor({ accountId: item.accountId, label: item.label })}
        />

        <Mail_List
          threads={threads}
          loading={loading}
          loadingMore={loadingMore}
          hasMore={hasMore}
          error={error}
          accountErrors={accountErrors.map((item) => t('list.accountError', { email: accountEmail(item.accountId), message: item.message }))}
          selected={selected}
          activeKey={openKey}
          folder={labelName ? labelName : listFolder === 'LABEL' ? (labelsFor(singleAccount).find((label) => label.id === folder)?.name ?? folder) : listFolder}
          query={query}
          busy={busy}
          accountTone={accountTone}
          accountEmail={accountEmail}
          labelsFor={labelsFor}
          onOpen={openItem}
          onSelect={(key) => setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))}
          onSelectAll={() => setSelected(threads.map((item) => threadKey(item.accountId, item.id)))}
          onClearSelection={() => setSelected([])}
          onBulk={(action) => void runAction(selectedTargets(), action)}
          onBulkLabels={() =>
            openLabelPicker(
              selectedTargets(),
              threads.filter((item) => selected.includes(threadKey(item.accountId, item.id))).map((item) => item.labelIds),
            )
          }
          onStar={(item) => void runAction([{ accountId: item.accountId, threadId: item.id }], item.starred ? 'unstar' : 'star')}
          onLoadMore={() => void loadMore()}
        />

        <Mail_Reader
          key={openKey}
          thread={openKey ? thread : null}
          loading={Boolean(openKey) && loadingThread}
          error={openKey ? threadError : ''}
          labels={thread ? labelsFor(thread.accountId) : []}
          busy={busy}
          onAction={(action) => void runAction(openThreadTarget, action)}
          onReply={startReply}
          onForward={startForward}
          onLabels={() => thread && openLabelPicker(openThreadTarget, [thread.labelIds])}
          onAskJarvis={askJarvis}
          onDownload={(messageId, attachment) => thread && void download(thread.accountId, messageId, attachment)}
          onClose={() => update({ open: '' })}
        />
      </div>

      {compose && (
        <Mail_Composer
          key={`${compose.mode}-${compose.replyToMessageId ?? compose.forwardMessageId ?? 'new'}`}
          initial={compose}
          accounts={accounts}
          suggestions={suggestions}
          sending={sending}
          onSend={async (draft, files) => {
            const ok = await send(draft, files);
            if (ok) {
              if (thread && draft.replyToMessageId) void fetchThread();
              void fetchThreads();
            }
            return ok;
          }}
          onClose={() => setCompose(null)}
        />
      )}

      {labelEditor && (
        <Mail_Label_Editor
          accounts={accounts}
          accountId={labelEditor.accountId}
          label={labelEditor.label}
          busy={busy}
          onSave={async (accountId, payload, labelId) => {
            const ok = await saveLabel(accountId, payload, labelId);
            if (ok) {
              void fetchLabels();
              refreshCounts([accountId]);
            }
            return ok;
          }}
          onDelete={async (accountId, labelId) => {
            const ok = await deleteLabel(accountId, labelId);
            if (ok) {
              if (folder === labelId) update({ folder: 'INBOX' });
              void fetchLabels();
            }
            return ok;
          }}
          onClose={() => setLabelEditor(null)}
        />
      )}

      {picker && (
        <Mail_Label_Picker
          labels={pickerLabels(picker.targets)}
          current={picker.current}
          busy={busy}
          onApply={(add, remove) => applyLabels(picker.targets, add, remove)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
};

export default Mail;
