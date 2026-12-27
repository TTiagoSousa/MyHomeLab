import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { QuickShortcut } from '../../api/shortcuts';
import Icon from '../../components/Icon';
import { useColors } from '../../theme/useColors';
import { shortcutIcon, shortcutTitle, shortcutToday } from './shortcutLook';

interface ShortcutTileProps {
  shortcut: QuickShortcut;
  busy: boolean;
  compact?: boolean;
  onPress: (shortcut: QuickShortcut) => void;
  onLongPress?: (shortcut: QuickShortcut) => void;
  footer?: ReactNode;
}

const ShortcutTile = ({ shortcut, busy, compact, onPress, onLongPress, footer }: ShortcutTileProps) => {
  const colors = useColors();
  const title = shortcutTitle(shortcut);
  const today = shortcutToday(shortcut);

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={today ? `${title}, ${today}` : title}
      onPress={() => onPress(shortcut)}
      onLongPress={onLongPress ? () => onLongPress(shortcut) : undefined}
      style={({ pressed }) => [
        compact ? styles.compact : styles.tile,
        { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceHigh : colors.surface },
      ]}
    >
      <View style={[compact ? styles.compactBadge : styles.badge, { backgroundColor: colors.accentSoft }]}>
        {busy ? (
          <ActivityIndicator size='small' color={colors.accent} />
        ) : (
          <Icon name={shortcutIcon(shortcut.icon)} color={colors.accent} size={compact ? 18 : 24} />
        )}
      </View>
      <Text style={[compact ? styles.compactTitle : styles.title, { color: colors.textStrong }]} numberOfLines={compact ? 1 : 2}>
        {title}
      </Text>
      <Text style={[styles.today, { color: colors.textFaint }]} numberOfLines={1}>
        {today || ' '}
      </Text>
      {footer}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 8 },
  compact: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 4 },
  badge: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  compactBadge: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, fontWeight: '600', textAlign: 'center', minHeight: 34 },
  compactTitle: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  today: { fontSize: 12 },
});

export default ShortcutTile;
