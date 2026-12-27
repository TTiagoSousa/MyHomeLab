import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { CalendarEvent } from '../../api/planner';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useNotice } from '../../context/NoticeContext';
import { useColors } from '../../theme/useColors';
import { addDays, addMonths, dayStartIso, dayTitle, monthGrid, monthTitle, todayKey, weekdayNames } from '../../utils/days';
import { eventColor, eventsByDay } from './calendarLook';
import EventForm from './EventForm';
import EventRow from './EventRow';
import EventSheet from './EventSheet';
import { useCalendarRange } from './useCalendarRange';

const MAX_DOTS = 3;

const CalendarScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { notify } = useNotice();
  const [selected, setSelected] = useState(todayKey());
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [opened, setOpened] = useState<CalendarEvent | null>(null);
  const [formDay, setFormDay] = useState<string | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);

  const days = monthGrid(`${month}-01`);
  const { events, calendars, loading, refreshing, error, refresh, reload } = useCalendarRange(
    dayStartIso(days[0]),
    dayStartIso(addDays(days[days.length - 1], 1)),
  );
  const byDay = eventsByDay(events);
  const today = todayKey();
  const dayEvents = byDay.get(selected) ?? [];
  const colorOf = (event: CalendarEvent) => eventColor(event, calendars, colors.accent);

  const moveMonth = (step: number) => {
    const next = addMonths(`${month}-01`, step);
    setMonth(next.slice(0, 7));
    setSelected(next.slice(0, 7) === today.slice(0, 7) ? today : next);
  };

  const goToday = () => {
    setMonth(today.slice(0, 7));
    setSelected(today);
  };

  const pick = (day: string) => {
    setSelected(day);
    if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7));
  };

  const saved = () => {
    notify(t(editing ? 'calendar.form.updated' : 'calendar.form.saved'), 'success');
    setFormDay(null);
    setEditing(null);
    reload();
  };

  const startEdit = (event: CalendarEvent) => {
    setOpened(null);
    setEditing(event);
  };

  const canEdit = (event: CalendarEvent | null) =>
    Boolean(event && calendars.some((calendar) => calendar.id === event.calendarId && !calendar.readOnly));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={t('tabs.calendar')}
        right={<IconButton name='today' label={t('calendar.goToday')} onPress={goToday} />}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.accent]} tintColor={colors.accent} />
        }
      >
        <View style={styles.monthBar}>
          <IconButton name='chevronLeft' label={t('calendar.previousMonth')} onPress={() => moveMonth(-1)} />
          <Text style={[styles.monthTitle, { color: colors.textStrong }]}>{monthTitle(`${month}-01`)}</Text>
          <IconButton name='chevronRight' label={t('calendar.nextMonth')} onPress={() => moveMonth(1)} />
        </View>
        <View style={styles.week}>
          {weekdayNames().map((name, index) => (
            <Text key={index} style={[styles.weekday, { color: colors.textFaint }]}>
              {name}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {days.map((day) => {
            const inMonth = day.slice(0, 7) === month;
            const isSelected = day === selected;
            const isToday = day === today;
            const dots = (byDay.get(day) ?? []).slice(0, MAX_DOTS);
            return (
              <Pressable
                key={day}
                accessibilityRole='button'
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={dayTitle(day)}
                onPress={() => pick(day)}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.dayCircle,
                    isSelected && { backgroundColor: colors.accent },
                    !isSelected && isToday && { borderColor: colors.accent, borderWidth: 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      { color: isSelected ? colors.onAccent : inMonth ? colors.text : colors.textFaint },
                      isToday && styles.todayNumber,
                    ]}
                  >
                    {Number(day.slice(8))}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {dots.map((event, index) => (
                    <View key={index} style={[styles.dot, { backgroundColor: colorOf(event) }]} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.dayHead, { borderTopColor: colors.border }]}>
          <Text style={[styles.dayTitle, { color: colors.textStrong }]}>{dayTitle(selected)}</Text>
          {loading && <ActivityIndicator color={colors.accent} />}
        </View>
        {error ? (
          <Text style={[styles.message, { color: colors.danger }]}>{error}</Text>
        ) : !loading && dayEvents.length === 0 ? (
          <Text style={[styles.message, { color: colors.textFaint }]}>{t('calendar.emptyDay')}</Text>
        ) : (
          dayEvents.map((event) => (
            <EventRow key={`${event.id}-${event.occurrenceStart}`} event={event} color={colorOf(event)} onPress={setOpened} />
          ))
        )}
      </ScrollView>

      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('calendar.form.title')}
        onPress={() => setFormDay(selected)}
        style={({ pressed }) => [styles.fab, { backgroundColor: pressed ? colors.accentBright : colors.accent }]}
      >
        <Icon name='plus' size={26} color={colors.onAccent} />
      </Pressable>

      <EventSheet
        event={opened}
        color={opened ? colorOf(opened) : colors.accent}
        calendarName={calendars.find((calendar) => calendar.id === opened?.calendarId)?.name ?? ''}
        onClose={() => setOpened(null)}
        onEdit={canEdit(opened) ? startEdit : undefined}
      />
      <EventForm
        day={formDay}
        event={editing}
        calendars={calendars}
        onClose={() => {
          setFormDay(null);
          setEditing(null);
        }}
        onSaved={saved}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: 96 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 8 },
  monthTitle: { fontSize: 16, fontWeight: '600', textTransform: 'capitalize' },
  week: { flexDirection: 'row', paddingHorizontal: 8, paddingTop: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayNumber: { fontSize: 14, fontVariant: ['tabular-nums'] },
  todayNumber: { fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  dayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  dayTitle: { fontSize: 15, fontWeight: '600', textTransform: 'capitalize' },
  message: { fontSize: 14, paddingHorizontal: 16, paddingVertical: 12 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});

export default CalendarScreen;
