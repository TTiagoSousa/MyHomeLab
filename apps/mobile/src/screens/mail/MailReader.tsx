import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import { mailThread, modifyMail, type MailAccountLabels, type MailAction, type MailAttachment, type MailMessage, type MailThread } from '../../api/mail';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useNotice } from '../../context/NoticeContext';
import { useColors } from '../../theme/useColors';
import MailLabelPicker from './MailLabelPicker';
import { accountTone, bodyOf, formatSize, forwardDraft, fullDate, initialsOf, parseAddress, replyDraft, type ComposeDraft } from './mailFormat';
import { openAttachment, shareAttachment } from './openAttachment';

interface MailReaderProps {
  accountId: string;
  threadId: string;
  accounts: MailAccountLabels[];
  onClose: () => void;
  onCompose: (draft: ComposeDraft) => void;
  onChanged: (action: MailAction, labelIds?: string[]) => void;
}

const LEAVES_LIST: MailAction[] = ['archive', 'trash', 'untrash', 'inbox'];

const AttachmentChip = ({ accountId, message, attachment }: { accountId: string; message: MailMessage; attachment: MailAttachment }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);

  const run = async (action: typeof openAttachment) => {
    setBusy(true);
    try {
      await action(accountId, message.id, attachment);
    } catch (failure) {
      notify(errorText(failure), 'error');
    } finally {
      setBusy(false);
    }
  };

  const isImage = attachment.mimeType.startsWith('image/');
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('mail.reader.open', { name: attachment.filename })}
      onPress={() => run(openAttachment)}
      onLongPress={() => run(shareAttachment)}
      disabled={busy}
      style={({ pressed }) => [styles.chip, { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceHigh : colors.surface }]}
    >
      <View style={[styles.chipIcon, { backgroundColor: isImage ? colors.positiveSoft : colors.dangerSoft }]}>
        {busy ? (
          <ActivityIndicator size='small' color={colors.accent} />
        ) : (
          <Icon name={isImage ? 'image' : 'draft'} color={isImage ? colors.positive : colors.danger} size={18} />
        )}
      </View>
      <View style={styles.chipBody}>
        <Text style={[styles.chipName, { color: colors.text }]} numberOfLines={1}>
          {attachment.filename}
        </Text>
        <Text style={[styles.chipSize, { color: colors.textFaint }]}>{formatSize(attachment.size)}</Text>
      </View>
    </Pressable>
  );
};

const MessageCard = ({
  thread,
  message,
  open,
  onToggle,
  onReply,
}: {
  thread: MailThread;
  message: MailMessage;
  open: boolean;
  onToggle: () => void;
  onReply: (all: boolean) => void;
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const sender = parseAddress(message.from);
  const mine = sender.email.toLowerCase() === thread.email.toLowerCase();

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Pressable accessibilityRole='button' onPress={onToggle} style={styles.cardHead}>
        <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}>
          <Text style={[styles.initials, { color: colors.accent }]}>{initialsOf(sender.name)}</Text>
        </View>
        <View style={styles.cardTitles}>
          <View style={styles.line}>
            <Text style={[styles.sender, { color: colors.textStrong }]} numberOfLines={1}>
              {mine ? t('mail.reader.me') : sender.name}
            </Text>
            <Text style={[styles.when, { color: colors.textFaint }]}>{fullDate(message.date)}</Text>
          </View>
          <Text style={[styles.meta, { color: colors.textSoft }]} numberOfLines={open ? 3 : 1}>
            {open ? `${sender.email}\n${t('mail.reader.to')}: ${message.to}${message.cc ? `\n${t('mail.reader.cc')}: ${message.cc}` : ''}` : message.snippet}
          </Text>
        </View>
      </Pressable>
      {open && (
        <View style={styles.cardBody}>
          <Text selectable style={[styles.text, { color: colors.text }]}>
            {bodyOf(message) || t('mail.reader.emptyBody')}
          </Text>
          {message.attachments.length > 0 && (
            <View style={styles.attachments}>
              {message.attachments.map((attachment) => (
                <AttachmentChip key={attachment.attachmentId} accountId={thread.accountId} message={message} attachment={attachment} />
              ))}
            </View>
          )}
          <View style={styles.cardActions}>
            <IconButton name='reply' label={t('mail.reader.reply')} onPress={() => onReply(false)} />
            <IconButton name='replyAll' label={t('mail.reader.replyAll')} onPress={() => onReply(true)} />
          </View>
        </View>
      )}
    </View>
  );
};

const MailReader = ({ accountId, threadId, accounts, onClose, onCompose, onChanged }: MailReaderProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [thread, setThread] = useState<MailThread | null>(null);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const fetchThread = async () => {
    try {
      const loaded = await mailThread(accountId, threadId);
      setThread(loaded);
      const last = loaded.messages[loaded.messages.length - 1];
      setOpened(loaded.messages.filter((message) => message.unread || message.id === last?.id).map((message) => message.id));
      setError('');
      onChanged('read');
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  useEffect(() => {
    fetchThread();
  }, [accountId, threadId]);

  const act = async (action: MailAction, add: string[] = [], remove: string[] = []) => {
    setBusy(true);
    try {
      const result = await modifyMail([{ accountId, threadId }], action, add, remove);
      if (result.failed.length) throw new Error();
      const labelIds = thread ? [...thread.labelIds.filter((id) => !remove.includes(id)), ...add] : [];
      onChanged(action, labelIds);
      notify(t(`mail.done.${action}`), 'success');
      if (LEAVES_LIST.includes(action)) onClose();
      else if (thread) {
        if (action === 'labels') setThread({ ...thread, labelIds });
        if (action === 'star' || action === 'unstar')
          setThread({ ...thread, labelIds: action === 'star' ? [...thread.labelIds, 'STARRED'] : thread.labelIds.filter((id) => id !== 'STARRED') });
        if (action === 'unread') onClose();
      }
    } catch (failure) {
      notify(errorText(failure), 'error');
    } finally {
      setBusy(false);
    }
  };

  const account = accounts.find((item) => item.accountId === accountId);
  const labels = account?.labels ?? [];
  const inTrash = thread?.labelIds.includes('TRASH') ?? false;
  const inInbox = thread?.labelIds.includes('INBOX') ?? false;
  const starred = thread?.labelIds.includes('STARRED') ?? false;
  const userLabels = labels.filter((label) => label.type === 'user' && thread?.labelIds.includes(label.id));
  const last = thread?.messages[thread.messages.length - 1];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <IconButton name='back' label={t('mail.reader.back')} onPress={onClose} color={colors.text} />
        <View style={styles.spacer} />
        {busy && <ActivityIndicator size='small' color={colors.accent} />}
        {inInbox ? (
          <IconButton name='archive' label={t('mail.actions.archive')} onPress={() => act('archive')} disabled={!thread || busy} />
        ) : (
          <IconButton name='inbox' label={t('mail.actions.inbox')} onPress={() => act('inbox')} disabled={!thread || busy} />
        )}
        <IconButton name='label' label={t('mail.labels.apply')} onPress={() => setPicking(true)} disabled={!thread || busy} />
        <IconButton name='markUnread' label={t('mail.actions.unread')} onPress={() => act('unread')} disabled={!thread || busy} />
        <IconButton
          name={inTrash ? 'inbox' : 'trash'}
          label={t(inTrash ? 'mail.actions.untrash' : 'mail.actions.trash')}
          onPress={() => act(inTrash ? 'untrash' : 'trash')}
          disabled={!thread || busy}
        />
      </View>
      {!thread && !error && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
      {error ? (
        <View style={styles.center}>
          <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
          <Pressable accessibilityRole='button' onPress={fetchThread} style={[styles.retry, { borderColor: colors.border }]}>
            <Text style={{ color: colors.text }}>{t('mail.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {thread && (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.subjectRow}>
              <Text selectable style={[styles.subject, { color: colors.textStrong }]}>
                {thread.subject || t('mail.reader.noSubject')}
              </Text>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t(starred ? 'mail.actions.unstar' : 'mail.actions.star')}
                onPress={() => act(starred ? 'unstar' : 'star')}
                hitSlop={10}
              >
                <Icon name={starred ? 'star' : 'starOutline'} color={starred ? colors.attention : colors.textFaint} size={22} />
              </Pressable>
            </View>
            <View style={styles.tags}>
              {accounts.length > 1 && (
                <View style={[styles.tag, { borderColor: accountTone(accounts, accountId) }]}>
                  <Text style={[styles.tagText, { color: accountTone(accounts, accountId) }]}>{thread.email}</Text>
                </View>
              )}
              {userLabels.map((label) => (
                <View key={label.id} style={[styles.tag, { borderColor: label.color ?? colors.borderStrong, backgroundColor: colors.surfaceHigh }]}>
                  <Text style={[styles.tagText, { color: colors.textSoft }]}>{label.name}</Text>
                </View>
              ))}
            </View>
            {thread.messages.map((message) => (
              <MessageCard
                key={message.id}
                thread={thread}
                message={message}
                open={opened.includes(message.id)}
                onToggle={() =>
                  setOpened((current) => (current.includes(message.id) ? current.filter((id) => id !== message.id) : [...current, message.id]))
                }
                onReply={(all) => onCompose(replyDraft(thread, message, all))}
              />
            ))}
          </ScrollView>
          {last && (
            <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
              <Pressable
                accessibilityRole='button'
                onPress={() => onCompose(replyDraft(thread, last, false))}
                style={[styles.footerButton, { borderColor: colors.borderStrong }]}
              >
                <Icon name='reply' color={colors.text} size={18} />
                <Text style={[styles.footerText, { color: colors.text }]}>{t('mail.reader.reply')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole='button'
                onPress={() => onCompose(forwardDraft(thread, last))}
                style={[styles.footerButton, { borderColor: colors.borderStrong }]}
              >
                <Icon name='forward' color={colors.text} size={18} />
                <Text style={[styles.footerText, { color: colors.text }]}>{t('mail.reader.forward')}</Text>
              </Pressable>
            </View>
          )}
          <MailLabelPicker
            visible={picking}
            labels={labels}
            applied={thread.labelIds}
            onApply={(add, remove) => (add.length || remove.length ? act('labels', add, remove) : undefined)}
            onClose={() => setPicking(false)}
          />
        </>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 8, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  spacer: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 14, textAlign: 'center' },
  retry: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  content: { padding: 14, gap: 10, paddingBottom: 32 },
  subjectRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  subject: { flex: 1, fontSize: 20, fontWeight: '600', lineHeight: 27 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  tagText: { fontSize: 12, fontWeight: '600' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', gap: 12, padding: 12 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 13, fontWeight: '700' },
  cardTitles: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sender: { flex: 1, fontSize: 15, fontWeight: '600' },
  when: { fontSize: 12 },
  meta: { fontSize: 13, lineHeight: 18 },
  cardBody: { paddingHorizontal: 12, paddingBottom: 6, gap: 12 },
  text: { fontSize: 15, lineHeight: 22 },
  attachments: { gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 8 },
  chipIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chipBody: { flex: 1 },
  chipName: { fontSize: 14, fontWeight: '500' },
  chipSize: { fontSize: 12 },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  footer: { flexDirection: 'row', gap: 10, padding: 10, borderTopWidth: StyleSheet.hairlineWidth },
  footerButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 20, height: 42 },
  footerText: { fontSize: 14, fontWeight: '600' },
});

export default MailReader;
