import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { CalendarEvent } from '../../api/planner';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useColors } from '../../theme/useColors';
import { dayTitle, eventDays, timeLabel } from '../../utils/days';

interface EventSheetProps {
  event: CalendarEvent | null;
  color: string;
  calendarName: string;
  onClose: () => void;
  onEdit?: (event: CalendarEvent) => void;
}

const whenText = (event: CalendarEvent, allDay: string) => {
  const days = eventDays(event);
  const first = dayTitle(days[0]);
  const last = days.length > 1 ? dayTitle(days[days.length - 1]) : '';
  if (event.allDay) return last ? `${first} – ${last}` : `${first}\n${allDay}`;
  const times = `${timeLabel(event.occurrenceStart)} – ${timeLabel(event.occurrenceEnd)}`;
  return last ? `${first} ${timeLabel(event.occurrenceStart)} – ${last} ${timeLabel(event.occurrenceEnd)}` : `${first}\n${times}`;
};

const EventSheet = ({ event, color, calendarName, onClose, onEdit }: EventSheetProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={event !== null} transparent animationType='slide' onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel={t('common.close')} />
      {event && (
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.head}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <Text style={[styles.title, { color: colors.textStrong }]}>{event.title}</Text>
            {onEdit ? <IconButton name='newChat' label={t('calendar.form.edit')} onPress={() => onEdit(event)} /> : null}
            <IconButton name='close' label={t('common.close')} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.line}>
              <Icon name='calendar' size={18} color={colors.textFaint} />
              <Text style={[styles.text, { color: colors.text }]}>{whenText(event, t('calendar.allDay'))}</Text>
            </View>
            {event.location ? (
              <View style={styles.line}>
                <Icon name='place' size={18} color={colors.textFaint} />
                <Text style={[styles.text, { color: colors.text }]} selectable>
                  {event.location}
                </Text>
              </View>
            ) : null}
            {calendarName ? (
              <View style={styles.line}>
                <View style={[styles.dot, { backgroundColor: color }]} />
                <Text style={[styles.text, { color: colors.textSoft }]}>{calendarName}</Text>
              </View>
            ) : null}
            {event.notes ? (
              <Text style={[styles.notes, { color: colors.textSoft, borderTopColor: colors.border }]} selectable>
                {event.notes}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '75%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 8 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  title: { flex: 1, fontSize: 18, fontWeight: '600', paddingVertical: 10 },
  body: { paddingHorizontal: 20, paddingBottom: 8, gap: 14 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, marginHorizontal: 4 },
  notes: { fontSize: 14, lineHeight: 20, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
});

export default EventSheet;
