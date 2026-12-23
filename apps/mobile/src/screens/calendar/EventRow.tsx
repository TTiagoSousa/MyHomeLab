import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { CalendarEvent } from '../../api/planner';
import { useColors } from '../../theme/useColors';
import { timeLabel } from '../../utils/days';

interface EventRowProps {
  event: CalendarEvent;
  color: string;
  onPress: (event: CalendarEvent) => void;
}

const EventRow = ({ event, color, onPress }: EventRowProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      onPress={() => onPress(event)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceHigh }]}
    >
      <Text style={[styles.time, { color: colors.textSoft }]}>
        {event.allDay ? t('calendar.allDay') : timeLabel(event.occurrenceStart)}
      </Text>
      <View style={[styles.bar, { backgroundColor: color }]} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {event.title}
        </Text>
        {event.location ? (
          <Text style={[styles.place, { color: colors.textFaint }]} numberOfLines={1}>
            {event.location}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 16 },
  time: { width: 64, fontSize: 13, fontVariant: ['tabular-nums'] },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, minHeight: 22 },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15 },
  place: { fontSize: 12 },
});

export default EventRow;
