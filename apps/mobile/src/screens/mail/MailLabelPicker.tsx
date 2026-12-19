import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { MailLabel } from '../../api/mail';
import Icon from '../../components/Icon';
import { useColors } from '../../theme/useColors';

interface MailLabelPickerProps {
  visible: boolean;
  labels: MailLabel[];
  applied: string[];
  onApply: (add: string[], remove: string[]) => void;
  onClose: () => void;
}

const MailLabelPicker = ({ visible, labels, applied, onApply, onClose }: MailLabelPickerProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [chosen, setChosen] = useState<string[]>(applied);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (visible) {
      setChosen(applied);
      setQuery('');
    }
  }, [visible]);

  const userLabels = labels
    .filter((label) => label.type === 'user')
    .filter((label) => label.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((left, right) => left.name.localeCompare(right.name));

  const toggle = (id: string) => setChosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const apply = () => {
    onApply(
      chosen.filter((id) => !applied.includes(id)),
      applied.filter((id) => !chosen.includes(id) && labels.some((label) => label.id === id && label.type === 'user')),
    );
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType='slide' onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole='button' accessibilityLabel={t('mail.close')} onPress={onClose} style={[styles.scrim, { backgroundColor: colors.overlay }]} />
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.textStrong }]}>{t('mail.labels.applyTitle')}</Text>
          <Pressable accessibilityRole='button' onPress={apply} style={[styles.apply, { backgroundColor: colors.accent }]}>
            <Text style={[styles.applyText, { color: colors.onAccent }]}>{t('mail.labels.applyDone')}</Text>
          </Pressable>
        </View>
        <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceSunken }]}>
          <Icon name='search' color={colors.textFaint} size={18} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('mail.labels.filterPlaceholder')}
            placeholderTextColor={colors.textFaint}
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>
        <ScrollView style={styles.list} keyboardShouldPersistTaps='handled'>
          {!userLabels.length && <Text style={[styles.empty, { color: colors.textFaint }]}>{t('mail.labels.none')}</Text>}
          {userLabels.map((label) => {
            const on = chosen.includes(label.id);
            return (
              <Pressable
                key={label.id}
                accessibilityRole='checkbox'
                accessibilityState={{ checked: on }}
                onPress={() => toggle(label.id)}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceHigh }]}
              >
                <View style={[styles.box, { borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.accent : 'transparent' }]}>
                  {on && <Icon name='check' color={colors.onAccent} size={16} />}
                </View>
                <Icon name='label' color={label.color ?? colors.textSoft} size={18} />
                <Text style={[styles.rowText, { color: colors.text }]} numberOfLines={1}>
                  {label.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  scrim: { flex: 1 },
  sheet: { maxHeight: '75%', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 14 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 },
  title: { flex: 1, fontSize: 16, fontWeight: '600' },
  apply: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 },
  applyText: { fontSize: 14, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 8, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 10 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  list: { marginTop: 8 },
  empty: { fontSize: 14, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 46 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, fontSize: 15 },
});

export default MailLabelPicker;
