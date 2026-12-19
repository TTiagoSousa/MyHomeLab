import { useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { MailThreadItem } from '../../api/mail';
import Icon from '../../components/Icon';
import { useColors } from '../../theme/useColors';
import { initialsOf, listDate, parseAddress } from './mailFormat';

interface MailRowProps {
  thread: MailThreadItem;
  selected: boolean;
  selecting: boolean;
  accountLabel: string;
  accountColor: string;
  showRecipient: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
  onArchive: () => void;
  onToggleRead: () => void;
  onToggleStar: () => void;
}

const SWIPE_TRIGGER = 90;

const MailRow = ({
  thread,
  selected,
  selecting,
  accountLabel,
  accountColor,
  showRecipient,
  onOpen,
  onToggleSelect,
  onArchive,
  onToggleRead,
  onToggleStar,
}: MailRowProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const offset = useRef(new Animated.Value(0)).current;
  const handlers = useRef({ onArchive, onToggleRead });
  handlers.current = { onArchive, onToggleRead };

  const settle = (toValue: number, done?: () => void) =>
    Animated.timing(offset, { toValue, duration: 160, useNativeDriver: true }).start(() => done?.());

  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
      onPanResponderMove: (_, gesture) => offset.setValue(gesture.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx <= -SWIPE_TRIGGER) settle(-600, () => {
          handlers.current.onArchive();
          offset.setValue(0);
        });
        else if (gesture.dx >= SWIPE_TRIGGER) settle(0, () => handlers.current.onToggleRead());
        else settle(0);
      },
      onPanResponderTerminate: () => settle(0),
    }),
  ).current;

  const person = showRecipient ? parseAddress(thread.to).name : parseAddress(thread.from).name || thread.fromEmail;
  const weight = thread.unread ? '700' : '400';
  const leftHint = offset.interpolate({ inputRange: [0, SWIPE_TRIGGER], outputRange: [0, 1], extrapolate: 'clamp' });
  const rightHint = offset.interpolate({ inputRange: [-SWIPE_TRIGGER, 0], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View style={[styles.wrapper, { backgroundColor: colors.surfaceHigh }]}>
      <Animated.View style={[styles.hint, styles.hintLeft, { opacity: leftHint, backgroundColor: colors.accentSoft }]}>
        <Icon name={thread.unread ? 'markRead' : 'markUnread'} color={colors.accent} size={22} />
        <Text style={[styles.hintText, { color: colors.accent }]}>{t(thread.unread ? 'mail.actions.read' : 'mail.actions.unread')}</Text>
      </Animated.View>
      <Animated.View style={[styles.hint, styles.hintRight, { opacity: rightHint, backgroundColor: colors.positiveSoft }]}>
        <Text style={[styles.hintText, { color: colors.positive }]}>{t('mail.actions.archive')}</Text>
        <Icon name='archive' color={colors.positive} size={22} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: offset }] }} {...(selecting ? {} : responder.panHandlers)}>
        <Pressable
          accessibilityRole='button'
          accessibilityState={{ selected }}
          onPress={selecting ? onToggleSelect : onOpen}
          onLongPress={onToggleSelect}
          delayLongPress={300}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: selected ? colors.accentSoft : colors.background, borderBottomColor: colors.border },
            pressed && !selected && { backgroundColor: colors.surface },
          ]}
        >
          <View style={[styles.avatar, { backgroundColor: selected ? colors.accent : `${accountColor}26` }]}>
            {selected ? (
              <Icon name='check' color={colors.onAccent} size={20} />
            ) : (
              <Text style={[styles.initials, { color: accountColor }]}>{initialsOf(person)}</Text>
            )}
          </View>
          <View style={styles.body}>
            <View style={styles.line}>
              <Text style={[styles.person, { color: colors.textStrong, fontWeight: weight }]} numberOfLines={1}>
                {showRecipient ? t('mail.list.to', { to: person }) : person}
                {thread.messageCount > 1 ? <Text style={{ color: colors.textFaint, fontWeight: '400' }}>{`  ${thread.messageCount}`}</Text> : null}
              </Text>
              <Text style={[styles.date, { color: thread.unread ? colors.accent : colors.textFaint, fontWeight: thread.unread ? '600' : '400' }]}>
                {listDate(thread.date)}
              </Text>
            </View>
            <Text style={[styles.subject, { color: colors.text, fontWeight: thread.unread ? '600' : '400' }]} numberOfLines={1}>
              {thread.subject || t('mail.reader.noSubject')}
            </Text>
            <View style={styles.line}>
              <Text style={[styles.snippet, { color: colors.textSoft }]} numberOfLines={1}>
                {thread.snippet}
              </Text>
              {thread.hasAttachments && <Icon name='attach' color={colors.textFaint} size={15} />}
              {accountLabel ? (
                <View style={[styles.account, { borderColor: `${accountColor}66` }]}>
                  <Text style={[styles.accountText, { color: accountColor }]} numberOfLines={1}>
                    {accountLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t(thread.starred ? 'mail.actions.unstar' : 'mail.actions.star')}
            onPress={onToggleStar}
            hitSlop={10}
            style={styles.star}
          >
            <Icon name={thread.starred ? 'star' : 'starOutline'} color={thread.starred ? colors.attention : colors.textFaint} size={20} />
          </Pressable>
        </Pressable>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { overflow: 'hidden' },
  hint: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, gap: 10 },
  hintLeft: { justifyContent: 'flex-start' },
  hintRight: { justifyContent: 'flex-end' },
  hintText: { fontSize: 14, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  initials: { fontSize: 14, fontWeight: '700' },
  body: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  person: { flex: 1, fontSize: 15 },
  date: { fontSize: 12 },
  subject: { fontSize: 14 },
  snippet: { flex: 1, fontSize: 13 },
  account: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, maxWidth: 110 },
  accountText: { fontSize: 11, fontWeight: '600' },
  star: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
});

export default MailRow;
