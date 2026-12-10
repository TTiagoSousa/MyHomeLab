import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import IconButton from './IconButton';
import { useMenu } from '../context/MenuContext';
import { useColors } from '../theme/useColors';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}

const AppHeader = ({ title, subtitle, right }: AppHeaderProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { openMenu } = useMenu();

  return (
    <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.background }]}>
      <IconButton name='menu' label={t('nav.openMenu')} onPress={openMenu} color={colors.text} />
      <View style={styles.titles}>
        <Text style={[styles.title, { color: colors.textStrong }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={[styles.subtitle, { color: colors.textFaint }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      <View style={styles.right}>{right}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 8,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titles: { flex: 1, paddingHorizontal: 4 },
  title: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 12, marginTop: 1 },
  right: { flexDirection: 'row', alignItems: 'center' },
});

export default AppHeader;
