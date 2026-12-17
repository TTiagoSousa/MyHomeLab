import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import type { TabName } from '../../context/TabContext';
import { useColors } from '../../theme/useColors';

const ShortcutScreen = ({ tab }: { tab: TabName }) => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader title={t(`tabs.${tab}`)} />
      <View style={styles.center}>
        <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
          <Icon name='bolt' color={colors.accent} size={28} />
        </View>
        <Text style={[styles.title, { color: colors.textStrong }]}>{t('shortcuts.soon')}</Text>
        <Text style={[styles.text, { color: colors.textSoft }]}>{t('shortcuts.soonText')}</Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8 },
  badge: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 17, fontWeight: '600' },
  text: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
});

export default ShortcutScreen;
