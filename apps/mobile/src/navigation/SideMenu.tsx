import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Conversation } from '../api/types';
import Icon, { type IconName } from '../components/Icon';
import IconButton from '../components/IconButton';
import JarvisMark from '../components/JarvisMark';
import UpdateBanner from '../components/UpdateBanner';
import { useAuth } from '../context/AuthContext';
import { useConversations } from '../context/ConversationsContext';
import { useMenu } from '../context/MenuContext';
import { useOpenLink } from '../hooks/useOpenLink';
import { useConversationActions } from '../hooks/useConversationActions';
import { useColors } from '../theme/useColors';
import { DAY_GROUPS, dayGroupOf, shortDate } from '../utils/dates';
import { appVersion } from '../utils/version';

const hostOf = (server: string) => server.replace(/^https?:\/\//i, '');

const MenuRow = ({ icon, label, onPress, trailing }: { icon: IconName; label: string; onPress: () => void; trailing?: IconName }) => {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceHigh }]}
    >
      <Icon name={icon} color={colors.textSoft} size={20} />
      <Text style={[styles.rowText, { color: colors.text }]}>{label}</Text>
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
  const { conversations, loading, activeId, answeringIds, hasMore, showMore, openConversation, startConversation, fetchConversations } = useConversations();
  const { openActions, dialog } = useConversationActions();
  const openLink = useOpenLink();
  const [visible, setVisible] = useState(false);
  const panelWidth = Math.min(340, width * 0.86);
  const offset = useRef(new Animated.Value(-panelWidth)).current;

  const slideTo = (toValue: number, done?: () => void) =>
    Animated.timing(offset, { toValue, duration: 200, useNativeDriver: true }).start(() => done?.());

  useEffect(() => {
    if (open) {
      setVisible(true);
      fetchConversations();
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

  const groups = DAY_GROUPS.map((group) => ({
    group,
    items: conversations.filter((conversation) => dayGroupOf(conversation.lastMessageAt) === group),
  })).filter((entry) => entry.items.length);

  const select = (conversation: Conversation) => {
    openConversation(conversation.id);
    closeMenu();
  };

  const startNew = () => {
    startConversation();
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

        <Pressable
          accessibilityRole='button'
          onPress={startNew}
          style={({ pressed }) => [
            styles.newButton,
            { borderColor: colors.borderStrong, backgroundColor: pressed ? colors.surfaceHigh : colors.surface },
          ]}
        >
          <Icon name='plus' color={colors.accent} size={20} />
          <Text style={[styles.newText, { color: colors.text }]}>{t('conversation.new')}</Text>
        </Pressable>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {loading && conversations.length === 0 && <ActivityIndicator color={colors.accent} style={styles.loading} />}
          {!loading && conversations.length === 0 && (
            <Text style={[styles.empty, { color: colors.textFaint }]}>{t('nav.noConversations')}</Text>
          )}
          {groups.map(({ group, items }) => (
            <View key={group} style={styles.group}>
              <Text style={[styles.groupTitle, { color: colors.textFaint }]}>{t(`nav.groups.${group}`)}</Text>
              {items.map((conversation) => {
                const active = conversation.id === activeId;
                const answering = answeringIds.includes(conversation.id);
                return (
                  <Pressable
                    key={conversation.id}
                    onPress={() => select(conversation)}
                    onLongPress={() => openActions(conversation)}
                    style={({ pressed }) => [
                      styles.item,
                      active && { backgroundColor: colors.accentSoft },
                      pressed && !active && { backgroundColor: colors.surfaceHigh },
                    ]}
                  >
                    <View style={styles.itemText}>
                      <Text style={[styles.itemTitle, { color: active ? colors.textStrong : colors.text }]} numberOfLines={1}>
                        {conversation.title}
                      </Text>
                      <Text style={[styles.itemMeta, { color: answering ? colors.accent : colors.textFaint }]} numberOfLines={1}>
                        {[conversation.taskKey, answering ? t('nav.answering') : null, shortDate(conversation.lastMessageAt)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <IconButton name='more' label={t('conversation.actions')} onPress={() => openActions(conversation)} size={18} color={colors.textFaint} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          {hasMore && (
            <Pressable onPress={showMore} style={styles.more} hitSlop={6}>
              <Text style={[styles.moreText, { color: colors.accent }]}>{t('nav.showMore')}</Text>
            </Pressable>
          )}
        </ScrollView>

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
      {dialog}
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
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
  },
  newText: { fontSize: 15, fontWeight: '600' },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 8, paddingBottom: 12 },
  loading: { marginTop: 24 },
  more: { paddingHorizontal: 12, paddingVertical: 12 },
  moreText: { fontSize: 14, fontWeight: '600' },
  empty: { fontSize: 14, lineHeight: 20, paddingHorizontal: 12, paddingTop: 16 },
  group: { marginTop: 12 },
  groupTitle: { fontSize: 12, fontWeight: '600', paddingHorizontal: 12, paddingBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingLeft: 12, minHeight: 52 },
  itemText: { flex: 1, paddingVertical: 8 },
  itemTitle: { fontSize: 14, fontWeight: '500' },
  itemMeta: { fontSize: 12, marginTop: 2 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 8, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 8 },
  rowText: { flex: 1, fontSize: 14, fontWeight: '500' },
  info: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4 },
  infoText: { fontSize: 12 },
  infoHost: { flex: 1 },
  update: { paddingHorizontal: 4, paddingBottom: 4 },
});

export default SideMenu;
