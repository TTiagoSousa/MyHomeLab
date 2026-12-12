import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PermissionMode } from '../../api/types';
import Icon from '../../components/Icon';
import { countKey } from '../../i18n';
import { useColors } from '../../theme/useColors';

const MODES: PermissionMode[] = ['ask', 'auto'];
const MESSAGE_MAX_LENGTH = 4000;

interface ComposerProps {
  busy: boolean;
  canSendWhileBusy: boolean;
  stopping: boolean;
  showMode: boolean;
  mode: PermissionMode;
  rulesCount: number;
  unsent: { text: string; key: string } | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onMode: (mode: PermissionMode) => void;
  onForgetRules: () => void;
}

const Composer = ({ busy, canSendWhileBusy, stopping, showMode, mode, rulesCount, unsent, onSend, onStop, onMode, onForgetRules }: ComposerProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [input, setInput] = useState('');

  useEffect(() => {
    if (unsent) setInput((current) => current || unsent.text);
  }, [unsent?.key]);
  const hasText = Boolean(input.trim());
  const showStop = busy && !hasText;
  const canSend = hasText && (!busy || canSendWhileBusy);

  const submit = () => {
    if (!canSend) return;
    onSend(input);
    setInput('');
  };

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

      <View style={[styles.bar, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}>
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
  bar: { flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderRadius: 12, paddingLeft: 14, paddingRight: 6, paddingVertical: 6, gap: 8 },
  input: { flex: 1, minHeight: 36, maxHeight: 140, fontSize: 15, paddingVertical: 8 },
  action: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
});

export default Composer;
