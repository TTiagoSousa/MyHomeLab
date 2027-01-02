import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon, { type IconName } from '../components/Icon';
import JarvisMark from '../components/JarvisMark';
import UpdateBanner from '../components/UpdateBanner';
import { useAuth } from '../context/AuthContext';
import { useMenu } from '../context/MenuContext';
import { MENU_PAGES, useTab, type MenuPage } from '../context/TabContext';
import { useOpenLink } from '../hooks/useOpenLink';
import { useColors } from '../theme/useColors';
import { appVersion } from '../utils/version';

const hostOf = (server: string) => server.replace(/^https?:\/\//i, '');

const PAGE_ICONS: Record<MenuPage, IconName> = { today: 'today', health: 'health', calendar: 'calendar', todos: 'todos' };

interface MenuRowProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  trailing?: IconName;
  active?: boolean;
}

const MenuRow = ({ icon, label, onPress, trailing, active }: MenuRowProps) => {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        active && { backgroundColor: colors.accentSoft },
        pressed && { backgroundColor: colors.surfaceHigh },
      ]}
    >
      <Icon name={icon} color={active ? colors.accentBright : colors.textSoft} size={20} />
      <Text style={[styles.rowText, { color: active ? colors.accentBright : colors.text }]}>{label}</Text>
      {trailing && <Icon name={trailing} color={colors.textFaint} size={16} />}
    </Pressable>
  );
};

const SideMenu = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { open, closeMenu } = useMenu();
  const { user, server, signOut } = useAuth();
  const openLink = useOpenLink();
  const { tab, setTab } = useTab();
  const [visible, setVisible] = useState(false);
  const panelWidth = Math.min(340, width * 0.86);
  const offset = useRef(new Animated.Value(-panelWidth)).current;

  const slideTo = (toValue: number, done?: () => void) =>
    Animated.timing(offset, { toValue, duration: 200, useNativeDriver: true }).start(() => done?.());

  useEffect(() => {
    if (open) {
      setVisible(true);
      slideTo(0);
    } else {
      slideTo(-panelWidth, () => setVisible(false));
    }
  }, [open]);

  const dragToClose = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => gesture.dx < -12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (_, gesture) => offset.setValue(Math.min(0, gesture.dx)),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -panelWidth / 3 || gesture.vx < -0.5) closeMenu();
        else slideTo(0);
      },
      onPanResponderTerminate: () => slideTo(0),
    }),
  ).current;

  const openPage = (page: MenuPage) => {
    setTab(page);
    closeMenu();
  };

  const leave = () => {
    closeMenu();
    signOut();
  };

  return (
    <Modal visible={visible} transparent animationType='none' onRequestClose={closeMenu} statusBarTranslucent>
      <Animated.View
        style={[
          styles.backdrop,
          { backgroundColor: colors.overlay, opacity: offset.interpolate({ inputRange: [-panelWidth, 0], outputRange: [0, 1] }) },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={closeMenu} accessibilityLabel={t('nav.closeMenu')} />
      </Animated.View>
      <Animated.View
        {...dragToClose.panHandlers}
        style={[
          styles.panel,
          {
            width: panelWidth,
            backgroundColor: colors.sidebar,
            borderRightColor: colors.border,
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 8,
            transform: [{ translateX: offset }],
          },
        ]}
      >
        <View style={styles.head}>
          <JarvisMark size={36} />
          <View style={styles.headText}>
            <Text style={[styles.brand, { color: colors.textStrong }]}>MyHomeLab</Text>
            {user && (
              <Text style={[styles.user, { color: colors.textFaint }]} numberOfLines={1}>
                {t('nav.signedInAs', { name: user.username })}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.body}>
          {MENU_PAGES.map((page) => (
            <MenuRow key={page} icon={PAGE_ICONS[page]} label={t(`tabs.${page}`)} active={tab === page} onPress={() => openPage(page)} />
          ))}
        </View>

        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          <View style={styles.update}>
            <UpdateBanner />
          </View>
          {server ? (
            <MenuRow icon='openInNew' label={t('nav.openSite')} onPress={() => openLink(server)} />
          ) : null}
          <MenuRow icon='logout' label={t('nav.logout')} onPress={leave} />
          <View style={styles.info}>
            <Icon name='server' color={colors.textFaint} size={14} />
            <Text style={[styles.infoText, styles.infoHost, { color: colors.textFaint }]} numberOfLines={1}>
              {server ? hostOf(server) : t('nav.noServer')}
            </Text>
            <Text style={[styles.infoText, { color: colors.textFaint }]}>{t('nav.version', { version: appVersion() })}</Text>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill },
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRightWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  headText: { flex: 1 },
  brand: { fontSize: 17, fontWeight: '700' },
  user: { fontSize: 13, marginTop: 1 },
  body: { flex: 1, paddingHorizontal: 8, gap: 2 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 8, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 8 },
  rowText: { flex: 1, fontSize: 14, fontWeight: '500' },
  info: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4 },
  infoText: { fontSize: 12 },
  infoHost: { flex: 1 },
  update: { paddingHorizontal: 4, paddingBottom: 4 },
});

export default SideMenu;
