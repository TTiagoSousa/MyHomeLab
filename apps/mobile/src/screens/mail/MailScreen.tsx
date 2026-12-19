import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import { mailLabels, modifyMail, type MailAccountLabels, type MailAction, type MailFilter, type MailThreadItem } from '../../api/mail';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useNotice } from '../../context/NoticeContext';
import { countKey } from '../../i18n';
import { useColors } from '../../theme/useColors';
import MailComposer from './MailComposer';
import MailFolders from './MailFolders';
import MailReader from './MailReader';
import MailRow from './MailRow';
import { SYSTEM_FOLDERS, accountEmail, accountTone, emptyDraft, systemUnread, type ComposeDraft } from './mailFormat';
import { threadKey, useMailThreads } from './useMailThreads';

const INBOX_FILTER: MailFilter = { accountId: '', labelId: 'INBOX', labelName: '', q: '' };

const LEAVES: Partial<Record<MailAction, (thread: MailThreadItem, filter: MailFilter) => boolean>> = {
  archive: (_, filter) => !filter.q && filter.labelId === 'INBOX',
  trash: (_, filter) => filter.labelId !== 'TRASH',
  untrash: (_, filter) => filter.labelId === 'TRASH',
};

const patchFor = (action: MailAction, labelIds?: string[]) => (thread: MailThreadItem): MailThreadItem => {
  if (action === 'read') return { ...thread, unread: false };
  if (action === 'unread') return { ...thread, unread: true };
  if (action === 'star') return { ...thread, starred: true };
  if (action === 'unstar') return { ...thread, starred: false };
  if (action === 'labels' && labelIds) return { ...thread, labelIds };
  return thread;
};

const MailScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [accounts, setAccounts] = useState<MailAccountLabels[]>([]);
  const [labelsError, setLabelsError] = useState('');
  const [browse, setBrowse] = useState<MailFilter>(INBOX_FILTER);
  const [searching, setSearching] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [onlyAttachments, setOnlyAttachments] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [reading, setReading] = useState<{ accountId: string; threadId: string } | null>(null);
  const [draft, setDraft] = useState<ComposeDraft | null>(null);

  const searchQuery = [submitted.trim(), onlyUnread ? 'is:unread' : '', onlyAttachments ? 'has:attachment' : ''].filter(Boolean).join(' ');
  const filter: MailFilter = searching ? { accountId: browse.accountId, labelId: 'ALL', labelName: '', q: searchQuery } : browse;
  const searchReady = !searching || Boolean(searchQuery);
  const { threads, loading, refreshing, loadingMore, error, accountErrors, hasMore, fetchThreads, loadMore, patchThreads } = useMailThreads(
    filter,
    searchReady,
  );

  const fetchLabels = async () => {
    try {
      setAccounts(await mailLabels());
      setLabelsError('');
    } catch (failure) {
      setLabelsError(errorText(failure));
    }
  };

  useEffect(() => {
    fetchLabels();
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (draft) {
        setDraft(null);
        return true;
      }
      if (reading) {
        setReading(null);
        return true;
      }
      if (foldersOpen) {
        setFoldersOpen(false);
        return true;
      }
      if (selected.length) {
        setSelected([]);
        return true;
      }
      if (searching) {
        closeSearch();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [draft, reading, foldersOpen, selected.length, searching]);

  const closeSearch = () => {
    setSearching(false);
    setSearchText('');
    setSubmitted('');
    setOnlyUnread(false);
    setOnlyAttachments(false);
  };

  const applyLocally = (keys: string[], action: MailAction, labelIds?: string[]) =>
    patchThreads(keys, (thread) => (LEAVES[action]?.(thread, filter) ? null : patchFor(action, labelIds)(thread)));

  const bulk = async (action: MailAction, items: MailThreadItem[]) => {
    if (!items.length) return;
    const keys = items.map((item) => threadKey(item.accountId, item.id));
    applyLocally(keys, action);
    setSelected([]);
    try {
      const result = await modifyMail(
        items.map((item) => ({ accountId: item.accountId, threadId: item.id })),
        action,
      );
      if (result.failed.length) {
        notify(t('mail.partial', { count: result.failed.length }), 'error');
        fetchThreads();
      } else if (['archive', 'trash', 'untrash', 'inbox'].includes(action)) notify(t(`mail.done.${action}`, { count: items.length }), 'success');
      fetchLabels();
    } catch (failure) {
      notify(errorText(failure), 'error');
      fetchThreads();
    }
  };

  const toggleSelect = (thread: MailThreadItem) => {
    const key = threadKey(thread.accountId, thread.id);
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  };

  const selectedItems = threads.filter((thread) => selected.includes(threadKey(thread.accountId, thread.id)));
  const multiAccount = accounts.length > 1;
  const showAccountTag = multiAccount && !filter.accountId;
  const sections =
    searching && showAccountTag
      ? accounts
          .map((account) => ({ key: account.accountId, title: account.email, data: threads.filter((thread) => thread.accountId === account.accountId) }))
          .filter((section) => section.data.length)
      : [{ key: 'all', title: '', data: threads }];

  const labelTitle = (name: string) => name.split('/').pop() ?? name;
  const userLabel = accounts.find((account) => account.accountId === browse.accountId)?.labels.find((label) => label.id === browse.labelId);
  const folderTitle = browse.labelName
    ? labelTitle(browse.labelName)
    : SYSTEM_FOLDERS.some((folder) => folder === browse.labelId)
      ? t(`mail.folders.${browse.labelId}`)
      : labelTitle(userLabel?.name ?? browse.labelId);
  const unread = browse.labelName ? 0 : systemUnread(accounts, browse.accountId, browse.labelId);
  const accountTitle = browse.accountId ? accountEmail(accounts, browse.accountId) : t('mail.allAccounts');

  if (draft)
    return (
      <MailComposer
        initial={draft}
        accounts={accounts}
        onClose={() => setDraft(null)}
        onSent={() => {
          setDraft(null);
          if (['SENT', 'ALL'].includes(filter.labelId) || reading) fetchThreads();
        }}
      />
    );

  if (reading)
    return (
      <MailReader
        accountId={reading.accountId}
        threadId={reading.threadId}
        accounts={accounts}
        onClose={() => setReading(null)}
        onCompose={(next) => setDraft(next)}
        onChanged={(action, labelIds) => {
          applyLocally([threadKey(reading.accountId, reading.threadId)], action, labelIds);
          if (action !== 'read') fetchLabels();
        }}
      />
    );

  const header = selected.length ? (
    <View style={[styles.bar, { borderBottomColor: colors.border, backgroundColor: colors.accentSoft }]}>
      <IconButton name='close' label={t('mail.bulk.clear')} onPress={() => setSelected([])} color={colors.text} />
      <Text style={[styles.barTitle, { color: colors.textStrong }]}>{t(countKey('mail.bulk.selected', selected.length), { count: selected.length })}</Text>
      <IconButton name='archive' label={t('mail.actions.archive')} onPress={() => bulk('archive', selectedItems)} />
      <IconButton name='markRead' label={t('mail.actions.read')} onPress={() => bulk('read', selectedItems)} />
      <IconButton name='markUnread' label={t('mail.actions.unread')} onPress={() => bulk('unread', selectedItems)} />
      <IconButton
        name='trash'
        label={t(filter.labelId === 'TRASH' ? 'mail.actions.untrash' : 'mail.actions.trash')}
        onPress={() => bulk(filter.labelId === 'TRASH' ? 'untrash' : 'trash', selectedItems)}
      />
    </View>
  ) : searching ? (
    <View style={[styles.searchHeader, { borderBottomColor: colors.border }]}>
      <View style={styles.searchRow}>
        <IconButton name='back' label={t('mail.search.close')} onPress={closeSearch} color={colors.text} />
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          onSubmitEditing={() => setSubmitted(searchText)}
          autoFocus
          returnKeyType='search'
          autoCapitalize='none'
          placeholder={t('mail.search.placeholder')}
          placeholderTextColor={colors.textFaint}
          style={[styles.searchInput, { color: colors.text }]}
        />
        {searchText ? (
          <IconButton
            name='close'
            label={t('mail.search.clear')}
            onPress={() => {
              setSearchText('');
              setSubmitted('');
            }}
          />
        ) : null}
      </View>
      <View style={styles.chips}>
        <Pressable
          accessibilityRole='button'
          onPress={() => setFoldersOpen(true)}
          style={[styles.chip, { borderColor: colors.border, backgroundColor: browse.accountId ? colors.accentSoft : 'transparent' }]}
        >
          <Text style={[styles.chipText, { color: browse.accountId ? colors.accent : colors.textSoft }]} numberOfLines={1}>
            {accountTitle}
          </Text>
          <Icon name='chevronDown' color={colors.textFaint} size={16} />
        </Pressable>
        {[
          { on: onlyUnread, set: setOnlyUnread, label: t('mail.search.unread'), icon: 'markUnread' as const },
          { on: onlyAttachments, set: setOnlyAttachments, label: t('mail.search.attachments'), icon: 'attach' as const },
        ].map((chip) => (
          <Pressable
            key={chip.label}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: chip.on }}
            onPress={() => chip.set(!chip.on)}
            style={[styles.chip, { borderColor: chip.on ? colors.accent : colors.border, backgroundColor: chip.on ? colors.accentSoft : 'transparent' }]}
          >
            <Icon name={chip.icon} color={chip.on ? colors.accent : colors.textSoft} size={15} />
            <Text style={[styles.chipText, { color: chip.on ? colors.accent : colors.textSoft }]}>{chip.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  ) : (
    <>
      <AppHeader title={t('tabs.mail')} right={<IconButton name='search' label={t('mail.search.open')} onPress={() => setSearching(true)} />} />
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('mail.folders.open')}
        onPress={() => setFoldersOpen(true)}
        style={({ pressed }) => [styles.folderBar, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.surfaceHigh : colors.surface }]}
      >
        <View style={[styles.dot, { backgroundColor: browse.accountId ? accountTone(accounts, browse.accountId) : colors.textFaint }]} />
        <Text style={[styles.folderAccount, { color: colors.textSoft }]} numberOfLines={1}>
          {accountTitle}
        </Text>
        <Icon name='chevronRight' color={colors.textFaint} size={16} />
        <Text style={[styles.folderName, { color: colors.textStrong }]} numberOfLines={1}>
          {folderTitle}
        </Text>
        {unread > 0 && <Text style={[styles.folderUnread, { color: colors.accent }]}>{t('mail.unreadCount', { count: unread })}</Text>}
        <Icon name='chevronDown' color={colors.textFaint} size={18} />
      </Pressable>
    </>
  );

  const emptyText = searching
    ? searchQuery
      ? t('mail.list.emptySearch')
      : t('mail.search.hint')
    : browse.labelId === 'INBOX' && !browse.labelName
      ? t('mail.list.emptyInbox')
      : t('mail.list.empty');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      {header}
      {(labelsError || error || accountErrors.length > 0) && (
        <View style={[styles.notice, { backgroundColor: colors.dangerSoft }]}>
          <Icon name='info' color={colors.danger} size={16} />
          <Text style={[styles.noticeText, { color: colors.danger }]}>
            {error ||
              labelsError ||
              accountErrors.map((item) => t('mail.list.accountError', { email: accountEmail(accounts, item.accountId), message: item.message })).join('\n')}
          </Text>
        </View>
      )}
      <SectionList
        sections={searchReady ? sections : []}
        keyExtractor={(item) => threadKey(item.accountId, item.id)}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={[styles.section, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
              <View style={[styles.dot, { backgroundColor: accountTone(accounts, section.key) }]} />
              <Text style={[styles.sectionText, { color: colors.textSoft }]}>{`${section.title} (${section.data.length})`}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <MailRow
            thread={item}
            selected={selected.includes(threadKey(item.accountId, item.id))}
            selecting={selected.length > 0}
            accountLabel={showAccountTag && !searching ? accountEmail(accounts, item.accountId).split('@')[0] : ''}
            accountColor={accountTone(accounts, item.accountId)}
            showRecipient={!searching && ['SENT', 'DRAFT'].includes(filter.labelId)}
            onOpen={() => setReading({ accountId: item.accountId, threadId: item.id })}
            onToggleSelect={() => toggleSelect(item)}
            onArchive={() => bulk(filter.labelId === 'TRASH' ? 'untrash' : 'archive', [item])}
            onToggleRead={() => bulk(item.unread ? 'read' : 'unread', [item])}
            onToggleStar={() => bulk(item.starred ? 'unstar' : 'star', [item])}
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              fetchThreads(true);
              fetchLabels();
            }}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surface}
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading && searchReady ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <View style={styles.empty}>
              <Icon name={searching ? 'search' : 'inbox'} color={colors.textFaint} size={36} />
              <Text style={[styles.emptyText, { color: colors.textSoft }]}>{emptyText}</Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.more}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : hasMore ? (
            <View style={styles.more} />
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
      />
      {!selected.length && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('mail.compose.new')}
          onPress={() => setDraft(emptyDraft(browse.accountId || accounts[0]?.accountId || ''))}
          disabled={!accounts.length}
          style={({ pressed }) => [styles.fab, { backgroundColor: pressed ? colors.accentBright : colors.accent, opacity: accounts.length ? 1 : 0.5 }]}
        >
          <Icon name='newChat' color={colors.onAccent} size={20} />
          <Text style={[styles.fabText, { color: colors.onAccent }]}>{t('mail.compose.new')}</Text>
        </Pressable>
      )}
      <MailFolders
        visible={foldersOpen}
        accounts={accounts}
        filter={browse}
        onPick={(change) => {
          setBrowse((current) => ({ ...current, ...change }));
          setSelected([]);
        }}
        onClose={() => setFoldersOpen(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 8, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  barTitle: { flex: 1, fontSize: 16, fontWeight: '600', paddingHorizontal: 4 },
  searchHeader: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 8, gap: 4 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, height: 32, maxWidth: 200 },
  chipText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  folderBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 44, borderBottomWidth: StyleSheet.hairlineWidth },
  dot: { width: 8, height: 8, borderRadius: 4 },
  folderAccount: { fontSize: 13, maxWidth: '38%' },
  folderName: { flex: 1, fontSize: 14, fontWeight: '600' },
  folderUnread: { fontSize: 12, fontWeight: '600' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  sectionText: { fontSize: 13, fontWeight: '600' },
  listContent: { paddingBottom: 96, flexGrow: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, minHeight: 240 },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  more: { height: 56, alignItems: 'center', justifyContent: 'center' },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 16,
    elevation: 4,
  },
  fabText: { fontSize: 15, fontWeight: '600' },
});

export default MailScreen;
