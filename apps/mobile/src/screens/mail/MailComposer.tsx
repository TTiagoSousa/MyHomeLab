import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as DocumentPicker from 'expo-document-picker';
import { errorText } from '../../api/errorText';
import { sendMail, type MailAccountLabels, type OutgoingFile } from '../../api/mail';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useNotice } from '../../context/NoticeContext';
import { useColors } from '../../theme/useColors';
import { accountTone, formatSize, isEmailAddress, splitAddresses, type ComposeDraft } from './mailFormat';

const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

interface MailComposerProps {
  initial: ComposeDraft;
  accounts: MailAccountLabels[];
  onClose: () => void;
  onSent: () => void;
}

const AddressField = ({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (text: string) => void; autoFocus?: boolean }) => {
  const colors = useColors();
  return (
    <View style={[styles.field, { borderBottomColor: colors.border }]}>
      <Text style={[styles.fieldLabel, { color: colors.textFaint }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        autoFocus={autoFocus}
        autoCapitalize='none'
        autoCorrect={false}
        keyboardType='email-address'
        style={[styles.fieldInput, { color: colors.text }]}
        placeholderTextColor={colors.textFaint}
      />
    </View>
  );
};

const MailComposer = ({ initial, accounts, onClose, onSent }: MailComposerProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [accountId, setAccountId] = useState(initial.accountId || accounts[0]?.accountId || '');
  const [to, setTo] = useState(initial.to.join(', '));
  const [cc, setCc] = useState(initial.cc.join(', '));
  const [bcc, setBcc] = useState(initial.bcc.join(', '));
  const [showCopies, setShowCopies] = useState(initial.cc.length > 0 || initial.bcc.length > 0);
  const [subject, setSubject] = useState(initial.subject);
  const [text, setText] = useState(initial.text);
  const [files, setFiles] = useState<OutgoingFile[]>([]);
  const [keepForwarded, setKeepForwarded] = useState(initial.forwardAttachments.length > 0);
  const [choosingAccount, setChoosingAccount] = useState(false);
  const [sending, setSending] = useState(false);
  const fromLocked = initial.mode !== 'new';
  const from = accounts.find((account) => account.accountId === accountId);
  const total = files.reduce((sum, file) => sum + file.size, 0);

  const attach = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (picked.canceled) return;
    const next = [
      ...files,
      ...picked.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType ?? 'application/octet-stream',
        size: asset.size ?? 0,
      })),
    ];
    if (next.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
      notify(t('mail.compose.tooBig'), 'error');
      return;
    }
    setFiles(next);
  };

  const send = async () => {
    const recipients = { to: splitAddresses(to), cc: splitAddresses(cc), bcc: splitAddresses(bcc) };
    const all = [...recipients.to, ...recipients.cc, ...recipients.bcc];
    if (!recipients.to.length && !recipients.cc.length && !recipients.bcc.length) {
      notify(t('mail.compose.noRecipient'), 'error');
      return;
    }
    const invalid = all.filter((address) => !isEmailAddress(address));
    if (invalid.length) {
      notify(t('mail.compose.invalid', { list: invalid.join(', ') }), 'error');
      return;
    }
    setSending(true);
    try {
      await sendMail(
        {
          ...initial,
          ...recipients,
          accountId,
          subject: subject.trim(),
          text,
          forwardAttachments: keepForwarded ? initial.forwardAttachments : [],
        },
        files,
      );
      notify(t('mail.compose.sent'), 'success');
      onSent();
    } catch (failure) {
      notify(errorText(failure), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior='padding'>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <IconButton name='close' label={t('mail.compose.discard')} onPress={onClose} color={colors.text} />
          <Text style={[styles.title, { color: colors.textStrong }]} numberOfLines={1}>
            {t(`mail.compose.title.${initial.mode}`)}
          </Text>
          <IconButton name='attach' label={t('mail.compose.attach')} onPress={attach} disabled={sending} />
          <Pressable
            accessibilityRole='button'
            onPress={send}
            disabled={sending}
            style={[styles.send, { backgroundColor: colors.accent, opacity: sending ? 0.6 : 1 }]}
          >
            {sending ? <ActivityIndicator size='small' color={colors.onAccent} /> : <Icon name='send' color={colors.onAccent} size={16} />}
            <Text style={[styles.sendText, { color: colors.onAccent }]}>{t(sending ? 'mail.compose.sending' : 'mail.compose.send')}</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={styles.content}>
          <Pressable
            accessibilityRole='button'
            disabled={fromLocked || accounts.length < 2}
            onPress={() => setChoosingAccount(true)}
            style={[styles.field, { borderBottomColor: colors.border }]}
          >
            <Text style={[styles.fieldLabel, { color: colors.textFaint }]}>{t('mail.compose.from')}</Text>
            <View style={[styles.dot, { backgroundColor: accountTone(accounts, accountId) }]} />
            <Text style={[styles.fieldInput, { color: colors.text }]} numberOfLines={1}>
              {from?.email ?? ''}
            </Text>
            {!fromLocked && accounts.length > 1 && <Icon name='chevronDown' color={colors.textFaint} size={18} />}
          </Pressable>
          <View style={styles.toRow}>
            <View style={styles.flex}>
              <AddressField label={t('mail.compose.to')} value={to} onChange={setTo} autoFocus={initial.mode === 'new' || initial.mode === 'forward'} />
            </View>
            {!showCopies && (
              <Pressable accessibilityRole='button' onPress={() => setShowCopies(true)} style={[styles.copies, { borderBottomColor: colors.border }]}>
                <Text style={[styles.copiesText, { color: colors.accent }]}>{t('mail.compose.ccBcc')}</Text>
              </Pressable>
            )}
          </View>
          {showCopies && (
            <>
              <AddressField label={t('mail.compose.cc')} value={cc} onChange={setCc} />
              <AddressField label={t('mail.compose.bcc')} value={bcc} onChange={setBcc} />
            </>
          )}
          <View style={[styles.field, { borderBottomColor: colors.border }]}>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder={t('mail.compose.subject')}
              placeholderTextColor={colors.textFaint}
              style={[styles.fieldInput, styles.subject, { color: colors.textStrong }]}
            />
          </View>
          {(files.length > 0 || initial.forwardAttachments.length > 0) && (
            <View style={styles.files}>
              {files.map((file, index) => (
                <View key={`${file.uri}-${index}`} style={[styles.file, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Icon name={file.mimeType.startsWith('image/') ? 'image' : 'draft'} color={colors.textSoft} size={18} />
                  <Text style={[styles.fileName, { color: colors.text }]} numberOfLines={1}>
                    {file.name}
                  </Text>
                  <Text style={[styles.fileSize, { color: colors.textFaint }]}>{formatSize(file.size)}</Text>
                  <IconButton
                    name='close'
                    size={18}
                    label={t('mail.compose.removeFile', { name: file.name })}
                    onPress={() => setFiles((current) => current.filter((_, position) => position !== index))}
                  />
                </View>
              ))}
              {initial.forwardAttachments.length > 0 && (
                <Pressable
                  accessibilityRole='checkbox'
                  accessibilityState={{ checked: keepForwarded }}
                  onPress={() => setKeepForwarded((current) => !current)}
                  style={[styles.file, { borderColor: colors.border, backgroundColor: colors.surface }]}
                >
                  <View style={[styles.box, { borderColor: keepForwarded ? colors.accent : colors.borderStrong, backgroundColor: keepForwarded ? colors.accent : 'transparent' }]}>
                    {keepForwarded && <Icon name='check' color={colors.onAccent} size={14} />}
                  </View>
                  <Text style={[styles.fileName, { color: colors.text }]} numberOfLines={2}>
                    {t('mail.compose.keepAttachments', { list: initial.forwardAttachments.map((item) => item.filename).join(', ') })}
                  </Text>
                </Pressable>
              )}
              {files.length > 0 && <Text style={[styles.total, { color: colors.textFaint }]}>{t('mail.compose.total', { size: formatSize(total) })}</Text>}
            </View>
          )}
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            autoFocus={initial.mode === 'reply' || initial.mode === 'replyAll'}
            placeholder={t('mail.compose.body')}
            placeholderTextColor={colors.textFaint}
            textAlignVertical='top'
            style={[styles.body, { color: colors.text }]}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      <Modal visible={choosingAccount} transparent animationType='fade' onRequestClose={() => setChoosingAccount(false)}>
        <Pressable style={[styles.scrim, { backgroundColor: colors.overlay }]} onPress={() => setChoosingAccount(false)}>
          <View style={[styles.menu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {accounts.map((account) => (
              <Pressable
                key={account.accountId}
                accessibilityRole='button'
                onPress={() => {
                  setAccountId(account.accountId);
                  setChoosingAccount(false);
                }}
                style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: colors.surfaceHigh }]}
              >
                <View style={[styles.dot, { backgroundColor: accountTone(accounts, account.accountId) }]} />
                <Text style={[styles.fileName, { color: colors.text }]}>{account.email}</Text>
                {account.accountId === accountId && <Icon name='check' color={colors.accent} size={18} />}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 8, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, fontSize: 16, fontWeight: '600', paddingHorizontal: 4 },
  send: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, paddingHorizontal: 14, height: 36, marginLeft: 4 },
  sendText: { fontSize: 14, fontWeight: '600' },
  content: { paddingBottom: 40 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  fieldLabel: { fontSize: 14, minWidth: 44 },
  fieldInput: { flex: 1, fontSize: 15, paddingVertical: 10 },
  subject: { fontWeight: '600' },
  toRow: { flexDirection: 'row' },
  copies: { justifyContent: 'center', paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  copiesText: { fontSize: 14, fontWeight: '600' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  files: { padding: 12, gap: 8 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, paddingLeft: 10, minHeight: 44 },
  fileName: { flex: 1, fontSize: 14 },
  fileSize: { fontSize: 12 },
  total: { fontSize: 12, textAlign: 'right' },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  body: { minHeight: 260, fontSize: 15, lineHeight: 22, paddingHorizontal: 16, paddingTop: 14 },
  scrim: { flex: 1, justifyContent: 'center', padding: 24 },
  menu: { borderWidth: 1, borderRadius: 14, paddingVertical: 6 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48 },
});

export default MailComposer;
