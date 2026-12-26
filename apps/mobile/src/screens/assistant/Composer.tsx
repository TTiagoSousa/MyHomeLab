import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useTranslation } from 'react-i18next';
import type { OutgoingChatFile, PermissionMode } from '../../api/types';
import Icon from '../../components/Icon';
import { useNotice } from '../../context/NoticeContext';
import { countKey } from '../../i18n';
import { useColors } from '../../theme/useColors';

const MODES: PermissionMode[] = ['ask', 'auto'];
const MESSAGE_MAX_LENGTH = 4000;
const MAX_FILES = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];

interface ComposerProps {
  busy: boolean;
  canSendWhileBusy: boolean;
  stopping: boolean;
  showMode: boolean;
  mode: PermissionMode;
  rulesCount: number;
  unsent: { text: string; key: string; files?: OutgoingChatFile[] } | null;
  onSend: (text: string, files: OutgoingChatFile[]) => void;
  onStop: () => void;
  onMode: (mode: PermissionMode) => void;
  onForgetRules: () => void;
}

const Composer = ({ busy, canSendWhileBusy, stopping, showMode, mode, rulesCount, unsent, onSend, onStop, onMode, onForgetRules }: ComposerProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<OutgoingChatFile[]>([]);

  useEffect(() => {
    if (!unsent) return;
    setInput((current) => current || unsent.text);
    if (unsent.files?.length) setFiles((current) => (current.length ? current : (unsent.files ?? [])));
  }, [unsent?.key]);
  const hasText = Boolean(input.trim());
  const hasFiles = files.length > 0;
  const showStop = busy && !hasText && !hasFiles;
  const canSend = (hasText || hasFiles) && (!busy || (canSendWhileBusy && !hasFiles));

  const submit = () => {
    if (!canSend) return;
    onSend(input, files);
    setInput('');
    setFiles([]);
  };

  const pickFiles = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: FILE_TYPES, multiple: true, copyToCacheDirectory: true });
    if (picked.canceled) return;
    const chosen = picked.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? 'application/octet-stream',
      size: asset.size ?? 0,
    }));
    const tooBig = chosen.find((file) => file.size > MAX_FILE_BYTES);
    if (tooBig) notify(t('chat.fileTooBig', { name: tooBig.name }), 'error');
    const next = [...files, ...chosen.filter((file) => file.size <= MAX_FILE_BYTES)];
    if (next.length > MAX_FILES) notify(t('chat.tooManyFiles', { count: MAX_FILES }), 'error');
    setFiles(next.slice(0, MAX_FILES));
  };

  const removeFile = (file: OutgoingChatFile) => setFiles((current) => current.filter((item) => item !== file));

  return (
    <View style={[styles.composer, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
      {showMode && (
        <View style={styles.modeRow}>
          <Text style={[styles.modeLabel, { color: colors.textFaint }]}>{t('mode.label')}</Text>
          <View style={[styles.segment, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            {MODES.map((option) => {
              const active = mode === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole='button'
                  accessibilityState={{ selected: active }}
                  accessibilityHint={t(`mode.${option}Hint`)}
                  onPress={() => onMode(option)}
                  style={[styles.segmentItem, active && { backgroundColor: colors.accentSoft }]}
                >
                  <Text style={[styles.segmentText, { color: active ? colors.accent : colors.textSoft }]}>{t(`mode.${option}`)}</Text>
                </Pressable>
              );
            })}
          </View>
          {rulesCount > 0 && (
            <Pressable onPress={onForgetRules} hitSlop={6} style={styles.rules}>
              <Text style={[styles.rulesText, { color: colors.textFaint }]} numberOfLines={1}>
                {t(countKey('mode.rules', rulesCount), { count: rulesCount })}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {hasFiles && (
        <View style={styles.files}>
          {files.map((file, index) => (
            <View key={`${file.uri}-${index}`} style={[styles.file, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Icon name={file.mimeType.startsWith('image/') ? 'image' : 'attach'} color={colors.textFaint} size={14} />
              <Text style={[styles.fileName, { color: colors.textSoft }]} numberOfLines={1}>
                {file.name}
              </Text>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('chat.removeFile', { name: file.name })}
                onPress={() => removeFile(file)}
                hitSlop={8}
              >
                <Icon name='close' color={colors.textFaint} size={14} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <View style={[styles.bar, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('chat.attach')}
          onPress={() => void pickFiles()}
          disabled={busy || files.length >= MAX_FILES}
          hitSlop={4}
          style={[styles.attach, (busy || files.length >= MAX_FILES) && styles.disabled]}
        >
          <Icon name='attach' color={colors.textSoft} size={20} />
        </Pressable>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={busy ? t('chat.placeholderWorking') : t('chat.placeholder')}
          placeholderTextColor={colors.textFaint}
          accessibilityLabel={t('chat.inputLabel')}
          multiline
          maxLength={MESSAGE_MAX_LENGTH}
          style={[styles.input, { color: colors.text }]}
        />
        {showStop ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('chat.stop')}
            onPress={onStop}
            disabled={stopping}
            style={[styles.action, { backgroundColor: colors.text }, stopping && styles.disabled]}
          >
            <Icon name='stop' color={colors.background} size={18} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('chat.send')}
            onPress={submit}
            disabled={!canSend}
            style={[styles.action, { backgroundColor: canSend ? colors.accent : colors.surfaceHigh }]}
          >
            <Icon name='arrowUp' color={canSend ? colors.onAccent : colors.textFaint} size={20} />
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 8 },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modeLabel: { fontSize: 12, fontWeight: '600' },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: 7, padding: 2 },
  segmentItem: { borderRadius: 5, paddingHorizontal: 10, paddingVertical: 4 },
  segmentText: { fontSize: 12, fontWeight: '600' },
  rules: { flex: 1 },
  rulesText: { fontSize: 12, textAlign: 'right' },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  fileName: { flexShrink: 1, fontSize: 12 },
  bar: { flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderRadius: 12, paddingLeft: 4, paddingRight: 6, paddingVertical: 6, gap: 4 },
  attach: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 36, maxHeight: 140, fontSize: 15, paddingVertical: 8 },
  action: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
});

export default Composer;
