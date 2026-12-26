import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { MoodValues, QuickShortcut } from '../../api/shortcuts';
import IconButton from '../../components/IconButton';
import PrimaryButton from '../../components/PrimaryButton';
import TextField from '../../components/TextField';
import { useColors } from '../../theme/useColors';
import type { ShortcutInput } from './logShortcut';
import { formatNumber, MOOD_FACES, parseNumber, shortcutTitle } from './shortcutLook';

type MoodField = 'mood' | 'energy' | 'motivation';

const MOOD_FIELDS: MoodField[] = ['mood', 'energy', 'motivation'];

const SCALE = [1, 2, 3, 4, 5];

interface ShortcutValueSheetProps {
  shortcut: QuickShortcut | null;
  mood: MoodValues | null;
  lastWeightKg: number | null;
  onSubmit: (input: ShortcutInput) => void;
  onClose: () => void;
}

const ShortcutValueSheet = ({ shortcut, mood, lastWeightKg, onSubmit, onClose }: ShortcutValueSheetProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [weight, setWeight] = useState('');
  const [values, setValues] = useState<Record<MoodField, number>>({ mood: 3, energy: 3, motivation: 3 });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shortcut) return;
    setWeight(lastWeightKg !== null ? formatNumber(lastWeightKg) : '');
    setValues({ mood: mood?.mood ?? 3, energy: mood?.energy ?? 3, motivation: mood?.motivation ?? 3 });
    setError('');
  }, [shortcut?.id]);

  const submit = () => {
    if (shortcut?.kind === 'MOOD') {
      onSubmit({ mood: { ...values, note: null } });
      return;
    }
    const weightKg = parseNumber(weight);
    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 400) {
      setError(t('shortcuts.weight.range'));
      return;
    }
    onSubmit({ weightKg: Math.round(weightKg * 100) / 100 });
  };

  return (
    <Modal visible={shortcut !== null} transparent animationType='slide' onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel={t('common.close')} />
      {shortcut && (
        <KeyboardAvoidingView behavior='padding' style={styles.holder} pointerEvents='box-none'>
          <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: colors.textStrong }]} numberOfLines={1}>
                {shortcut.kind === 'MOOD' ? t('shortcuts.mood.title') : shortcutTitle(shortcut)}
              </Text>
              <IconButton name='close' label={t('common.close')} onPress={onClose} />
            </View>
            <View style={styles.body}>
              {shortcut.kind === 'MOOD' ? (
                MOOD_FIELDS.map((field) => (
                  <View key={field} style={styles.scaleRow}>
                    <Text style={[styles.scaleLabel, { color: colors.textSoft }]}>{t(`shortcuts.mood.${field}`)}</Text>
                    <View style={styles.scale}>
                      {SCALE.map((value) => {
                        const active = values[field] === value;
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole='button'
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={`${t(`shortcuts.mood.${field}`)} ${value}`}
                            onPress={() => setValues((current) => ({ ...current, [field]: value }))}
                            style={[
                              styles.scaleItem,
                              { borderColor: active ? colors.accent : colors.border, backgroundColor: active ? colors.accentSoft : colors.surfaceSunken },
                            ]}
                          >
                            <Text style={[styles.scaleText, { color: active ? colors.accentBright : colors.text }]}>
                              {field === 'mood' ? MOOD_FACES[value - 1] : value}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))
              ) : (
                <TextField
                  label={t('shortcuts.weight.label')}
                  value={weight}
                  onChangeText={setWeight}
                  keyboardType='decimal-pad'
                  autoFocus
                  selectTextOnFocus
                  maxLength={6}
                  onSubmitEditing={submit}
                />
              )}
              {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
              <PrimaryButton label={t('shortcuts.save')} icon='check' onPress={submit} />
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill },
  holder: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 8 },
  title: { flex: 1, fontSize: 18, fontWeight: '600', paddingVertical: 10 },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  scaleRow: { gap: 8 },
  scaleLabel: { fontSize: 13, fontWeight: '600' },
  scale: { flexDirection: 'row', gap: 8 },
  scaleItem: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scaleText: { fontSize: 18, fontWeight: '600' },
  error: { fontSize: 13 },
});

export default ShortcutValueSheet;
