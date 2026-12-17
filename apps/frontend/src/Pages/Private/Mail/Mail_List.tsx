import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailAction, MailLabel, MailThreadItem } from '../../../Hooks/Mail/mailTypes';
import Mail_Row from './Mail_Row';
import { threadKey } from './mailFormat';

interface Mail_List_Props {
  threads: MailThreadItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string;
  accountErrors: string[];
  selected: string[];
  activeKey: string;
  folder: string;
  query: string;
  busy: boolean;
  accountTone: (accountId: string) => string | null;
  accountEmail: (accountId: string) => string;
  labelsFor: (accountId: string) => MailLabel[];
  onOpen: (thread: MailThreadItem) => void;
  onSelect: (key: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBulk: (action: MailAction) => void;
  onBulkLabels: () => void;
  onStar: (thread: MailThreadItem) => void;
  onLoadMore: () => void;
}

const Mail_List = (props: Mail_List_Props) => {
  const { threads, loading, loadingMore, hasMore, error, accountErrors, selected, activeKey, folder, query, busy } = props;
  const { t } = useTranslation('mail');
  const sentinelRef = useRef<HTMLDivElement>(null);
  const allSelected = threads.length > 0 && selected.length === threads.length;
  const selectedThreads = threads.filter((thread) => selected.includes(threadKey(thread.accountId, thread.id)));
  const anyUnread = selectedThreads.some((thread) => thread.unread);
  const inTrash = folder === 'TRASH';
  const inSpam = folder === 'SPAM';
  const inInbox = folder === 'INBOX';

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) props.onLoadMore();
    }, { rootMargin: '200px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, threads.length, loadingMore]);

  const emptyText = query ? t('list.emptySearch', { q: query }) : inInbox ? t('list.emptyInbox') : t('list.empty');

  return (
    <section className='Mail_List' aria-busy={loading}>
      <div className={`Mail_Bulk${selected.length ? ' active' : ''}`}>
        <label className='Mail_Bulk_All' title={t('list.selectAll')}>
          <input type='checkbox' checked={allSelected} onChange={() => (allSelected ? props.onClearSelection() : props.onSelectAll())} aria-label={t('list.selectAll')} disabled={!threads.length} />
        </label>
        {selected.length > 0 ? (
          <>
            <span className='Mail_Bulk_Count'>{t('list.selected', { count: selected.length })}</span>
            <div className='Mail_Bulk_Actions'>
              {inTrash ? (
                <button type='button' onClick={() => props.onBulk('untrash')} disabled={busy}>{t('bulk.untrash')}</button>
              ) : inSpam ? (
                <button type='button' onClick={() => props.onBulk('notSpam')} disabled={busy}>{t('bulk.notSpam')}</button>
              ) : (
                <button type='button' onClick={() => props.onBulk(inInbox ? 'archive' : 'inbox')} disabled={busy} title={t(inInbox ? 'bulk.archive' : 'bulk.inbox')}>
                  {inInbox ? <Icon.Archive /> : <Icon.Inbox />}
                  <span>{t(inInbox ? 'bulk.archive' : 'bulk.inbox')}</span>
                </button>
              )}
              <button type='button' onClick={() => props.onBulk(anyUnread ? 'read' : 'unread')} disabled={busy}>
                <Icon.Mail />
                <span>{t(anyUnread ? 'bulk.read' : 'bulk.unread')}</span>
              </button>
              <button type='button' onClick={props.onBulkLabels} disabled={busy}>{t('labels.apply')}</button>
              {!inTrash && (
                <button type='button' className='danger' onClick={() => props.onBulk('trash')} disabled={busy}>
                  <Icon.Trash />
                  <span>{t('bulk.trash')}</span>
                </button>
              )}
              {!inSpam && !inTrash && (
                <button type='button' onClick={() => props.onBulk('spam')} disabled={busy}>{t('bulk.spam')}</button>
              )}
            </div>
            <button type='button' className='Mail_Bulk_Clear' onClick={props.onClearSelection} aria-label={t('bulk.clear')} title={t('bulk.clear')}>
              <Icon.Close />
            </button>
          </>
        ) : (
          <span className='Mail_Bulk_Folder'>{query ? `“${query}”` : t(`folders.${folder}`, { defaultValue: folder })}</span>
        )}
      </div>

      {accountErrors.map((message) => (
        <p key={message} className='Mail_List_Warning'>{message}</p>
      ))}

      <div className='Mail_List_Scroll'>
        {loading && !threads.length ? (
          <ul className='Mail_Rows skeleton' aria-label={t('list.loading')}>
            {Array.from({ length: 8 }, (_, index) => (
              <li key={index} className='Mail_Row_Skeleton'>
                <span />
                <span />
              </li>
            ))}
          </ul>
        ) : error ? (
          <p className='Mail_List_Empty error'>{error}</p>
        ) : !threads.length ? (
          <p className='Mail_List_Empty'>{emptyText}</p>
        ) : (
          <ul className={`Mail_Rows${loading ? ' refreshing' : ''}`}>
            {threads.map((thread) => {
              const key = threadKey(thread.accountId, thread.id);
              return (
                <Mail_Row
                  key={key}
                  thread={thread}
                  selected={selected.includes(key)}
                  active={activeKey === key}
                  showRecipient={folder === 'SENT' || folder === 'DRAFT'}
                  accountTone={props.accountTone(thread.accountId)}
                  accountEmail={props.accountEmail(thread.accountId)}
                  labels={props.labelsFor(thread.accountId)}
                  onOpen={() => props.onOpen(thread)}
                  onSelect={() => props.onSelect(key)}
                  onStar={() => props.onStar(thread)}
                />
              );
            })}
          </ul>
        )}
        {hasMore && threads.length > 0 && (
          <div ref={sentinelRef} className='Mail_List_More'>
            <button type='button' onClick={props.onLoadMore} disabled={loadingMore}>
              {loadingMore ? t('list.loading') : t('list.loadMore')}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default Mail_List;
