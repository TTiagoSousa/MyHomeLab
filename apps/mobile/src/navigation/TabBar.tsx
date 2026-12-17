import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon, { type IconName } from '../components/Icon';
import { TABS, useTab, type TabName } from '../context/TabContext';
import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { useColors } from '../theme/useColors';

const TAB_ICONS: Record<TabName, IconName> = {
  chat: 'chat',
  conversations: 'history',
  shortcutOne: 'bolt',
  shortcutTwo: 'bolt',
};

const TabBar = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { tab, setTab } = useTab();
  const keyboardOpen = useKeyboardOpen();

  if (keyboardOpen) return null;

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 6) },
      ]}
    >
      {TABS.map((name) => {
        const active = name === tab;
        const color = active ? colors.accent : colors.textFaint;
        return (
          <Pressable
            key={name}
            accessibilityRole='tab'
            accessibilityState={{ selected: active }}
            accessibilityLabel={t(`tabs.${name}`)}
            onPress={() => setTab(name)}
            style={styles.item}
          >
            <View style={[styles.pill, active && { backgroundColor: colors.accentSoft }]}>
              <Icon name={TAB_ICONS[name]} color={color} size={22} />
            </View>
            <Text style={[styles.label, { color: active ? colors.textStrong : colors.textFaint }]} numberOfLines={1}>
              {t(`tabs.${name}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  item: { flex: 1, alignItems: 'center', gap: 2 },
  pill: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, fontWeight: '600' },
});

export default TabBar;
