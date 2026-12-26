import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { QuickShortcut } from '../../api/shortcuts';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useColors } from '../../theme/useColors';
import ShortcutEditor from './ShortcutEditor';
import ShortcutTile from './ShortcutTile';
import ShortcutValueSheet from './ShortcutValueSheet';
import { useShortcuts } from './useShortcuts';

const COLUMNS = 3;

const ShortcutsScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const shortcuts = useShortcuts();
  const [editing, setEditing] = useState(false);
  const [opened, setOpened] = useState<QuickShortcut | 'new' | null>(null);

  const saved = () => {
    setOpened(null);
    shortcuts.fetchShortcuts();
  };

  const cells: (QuickShortcut | 'new')[] = [...shortcuts.shortcuts, 'new'];
  const rows = Array.from({ length: Math.ceil(cells.length / COLUMNS) }, (_, index) => cells.slice(index * COLUMNS, index * COLUMNS + COLUMNS));
  const last = shortcuts.shortcuts.length - 1;

  const moveButtons = (shortcut: QuickShortcut, index: number) => (
    <View style={styles.moves}>
      <IconButton
        name='chevronLeft'
        label={t('shortcuts.moveBack')}
        onPress={() => shortcuts.move(shortcut.id, -1)}
        disabled={index === 0}
        size={20}
      />
      <IconButton
        name='chevronRight'
        label={t('shortcuts.moveForward')}
        onPress={() => shortcuts.move(shortcut.id, 1)}
        disabled={index === last}
        size={20}
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={t('tabs.shortcuts')}
        right={
          <IconButton
            name={editing ? 'check' : 'edit'}
            label={editing ? t('shortcuts.done') : t('shortcuts.edit')}
            onPress={() => setEditing((current) => !current)}
            color={editing ? colors.accent : colors.text}
          />
        }
      />
      {shortcuts.loading ? (
        <ActivityIndicator color={colors.accent} style={styles.loader} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={shortcuts.refreshing} onRefresh={shortcuts.refresh} colors={[colors.accent]} tintColor={colors.accent} />
          }
        >
          {shortcuts.error ? <Text style={[styles.message, { color: colors.danger }]}>{shortcuts.error}</Text> : null}
          {editing ? <Text style={[styles.message, { color: colors.textSoft }]}>{t('shortcuts.editHint')}</Text> : null}
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((cell, cellIndex) =>
                cell === 'new' ? (
                  <Pressable
                    key='new'
                    accessibilityRole='button'
                    accessibilityLabel={t('shortcuts.add')}
                    onPress={() => setOpened('new')}
                    style={({ pressed }) => [
                      styles.add,
                      { borderColor: colors.borderStrong, backgroundColor: pressed ? colors.surfaceHigh : 'transparent' },
                    ]}
                  >
                    <Icon name='plus' color={colors.textSoft} size={26} />
                    <Text style={[styles.addText, { color: colors.textSoft }]}>{t('shortcuts.add')}</Text>
                  </Pressable>
                ) : (
                  <ShortcutTile
                    key={cell.id}
                    shortcut={cell}
                    busy={shortcuts.busyId === cell.id}
                    onPress={editing ? setOpened : shortcuts.press}
                    onLongPress={setOpened}
                    footer={editing ? moveButtons(cell, rowIndex * COLUMNS + cellIndex) : undefined}
                  />
                ),
              )}
              {Array.from({ length: COLUMNS - row.length }, (_, index) => (
                <View key={`gap-${index}`} style={styles.gap} />
              ))}
            </View>
          ))}
        </ScrollView>
      )}
      <ShortcutValueSheet
        shortcut={shortcuts.asking}
        mood={shortcuts.reply?.mood ?? null}
        lastWeightKg={shortcuts.reply?.lastWeightKg ?? null}
        onSubmit={shortcuts.answer}
        onClose={shortcuts.cancelAsk}
      />
      <ShortcutEditor shortcut={opened} onClose={() => setOpened(null)} onSaved={saved} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loader: { paddingVertical: 32 },
  content: { padding: 12, gap: 10, paddingBottom: 32 },
  message: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  row: { flexDirection: 'row', gap: 10 },
  gap: { flex: 1 },
  add: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 14, minHeight: 120 },
  addText: { fontSize: 13, fontWeight: '600' },
  moves: { flexDirection: 'row', justifyContent: 'center', marginTop: -4 },
});

export default ShortcutsScreen;
