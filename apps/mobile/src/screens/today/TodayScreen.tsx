import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import { weather as fetchWeatherReply, type CalendarEvent, type WeatherReply } from '../../api/planner';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import { useTab } from '../../context/TabContext';
import { useColors } from '../../theme/useColors';
import { addDays, dayStartIso, dayTitle, todayKey } from '../../utils/days';
import { eventColor, eventsByDay } from '../calendar/calendarLook';
import EventRow from '../calendar/EventRow';
import EventSheet from '../calendar/EventSheet';
import { useCalendarRange } from '../calendar/useCalendarRange';
import TodoRow from '../todos/TodoRow';
import { dueDayKey } from '../todos/todoDates';
import ShortcutTile from '../shortcuts/ShortcutTile';
import ShortcutValueSheet from '../shortcuts/ShortcutValueSheet';
import { useShortcuts } from '../shortcuts/useShortcuts';
import { useTodos } from '../todos/useTodos';
import { weatherOf } from './weatherLook';

const Block = ({ title, action, onAction, children }: { title: string; action: string; onAction: () => void; children: ReactNode }) => {
  const colors = useColors();
  return (
    <View style={[styles.block, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.blockHead}>
        <Text style={[styles.blockTitle, { color: colors.textStrong }]}>{title}</Text>
        <Pressable accessibilityRole='button' onPress={onAction} hitSlop={8} style={styles.blockAction}>
          <Text style={[styles.blockActionText, { color: colors.accent }]}>{action}</Text>
          <Icon name='chevronRight' size={16} color={colors.accent} />
        </Pressable>
      </View>
      {children}
    </View>
  );
};

const TODAY_SHORTCUTS = 4;

const TodayScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { setTab } = useTab();
  const today = todayKey();
  const calendar = useCalendarRange(dayStartIso(today), dayStartIso(addDays(today, 1)));
  const tasks = useTodos('open');
  const shortcuts = useShortcuts();
  const [forecast, setForecast] = useState<WeatherReply | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [opened, setOpened] = useState<CalendarEvent | null>(null);

  const fetchWeather = async () => {
    try {
      setForecast(await fetchWeatherReply());
      setWeatherError('');
    } catch (failure) {
      setWeatherError(errorText(failure));
    }
  };

  useEffect(() => {
    fetchWeather();
  }, []);

  const refresh = () => {
    calendar.refresh();
    tasks.refresh();
    shortcuts.fetchShortcuts();
    fetchWeather();
  };

  const agenda = eventsByDay(calendar.events).get(today) ?? [];
  const dueTasks = tasks.todos.filter((todo) => {
    const day = dueDayKey(todo);
    return day !== null && day <= today;
  });
  const listName = (id: string) => tasks.lists.find((list) => list.id === id)?.name ?? '';
  const colorOf = (event: CalendarEvent) => eventColor(event, calendar.calendars, colors.accent);
  const current = forecast?.forecast?.current;
  const todayForecast = forecast?.forecast?.daily.find((day) => day.date === today) ?? forecast?.forecast?.daily[0];
  const look = current ? weatherOf(current.weatherCode, current.isDay) : null;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader title={t('tabs.today')} subtitle={dayTitle(today)} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={calendar.refreshing || tasks.refreshing}
            onRefresh={refresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
      >
        {shortcuts.shortcuts.length > 0 ? (
          <View style={styles.shortcuts}>
            {shortcuts.shortcuts.slice(0, TODAY_SHORTCUTS).map((shortcut) => (
              <ShortcutTile key={shortcut.id} shortcut={shortcut} busy={shortcuts.busyId === shortcut.id} compact onPress={shortcuts.press} />
            ))}
            {Array.from({ length: Math.max(0, TODAY_SHORTCUTS - shortcuts.shortcuts.length) }, (_, index) => (
              <View key={`gap-${index}`} style={styles.shortcutGap} />
            ))}
          </View>
        ) : null}

        {forecast?.location && current && look ? (
          <View style={[styles.weather, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={styles.weatherSymbol}>{look.symbol}</Text>
            <View style={styles.weatherTexts}>
              <Text style={[styles.weatherTemp, { color: colors.textStrong }]}>{Math.round(current.temperature)}°</Text>
              <Text style={[styles.weatherPlace, { color: colors.textSoft }]} numberOfLines={1}>
                {forecast.location.name} · {t(`today.weather.${look.key}`)}
              </Text>
            </View>
            {todayForecast ? (
              <View style={styles.weatherRange}>
                <Text style={[styles.weatherMax, { color: colors.text }]}>
                  {t('today.weather.max', { value: Math.round(todayForecast.max) })}
                </Text>
                <Text style={[styles.weatherMin, { color: colors.textFaint }]}>
                  {t('today.weather.min', { value: Math.round(todayForecast.min) })}
                </Text>
                {todayForecast.rainChance !== null ? (
                  <Text style={[styles.weatherMin, { color: colors.textFaint }]}>
                    {t('today.weather.rain', { value: todayForecast.rainChance })}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : forecast && !forecast.location ? (
          <Text style={[styles.hint, { color: colors.textFaint }]}>{t('today.weather.noCity')}</Text>
        ) : weatherError ? (
          <Text style={[styles.hint, { color: colors.danger }]}>{weatherError}</Text>
        ) : null}

        <Block title={t('today.agenda')} action={t('today.openCalendar')} onAction={() => setTab('calendar')}>
          {calendar.loading ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : calendar.error ? (
            <Text style={[styles.message, { color: colors.danger }]}>{calendar.error}</Text>
          ) : agenda.length === 0 ? (
            <Text style={[styles.message, { color: colors.textFaint }]}>{t('today.noEvents')}</Text>
          ) : (
            agenda.map((event) => (
              <EventRow key={`${event.id}-${event.occurrenceStart}`} event={event} color={colorOf(event)} onPress={setOpened} />
            ))
          )}
        </Block>

        <Block title={t('today.tasks')} action={t('today.openTodos')} onAction={() => setTab('todos')}>
          {tasks.loading ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : tasks.error ? (
            <Text style={[styles.message, { color: colors.danger }]}>{tasks.error}</Text>
          ) : dueTasks.length === 0 ? (
            <Text style={[styles.message, { color: colors.textFaint }]}>{t('today.noTasks')}</Text>
          ) : (
            dueTasks.map((todo) => (
              <TodoRow
                key={todo.id}
                todo={todo}
                listName={listName(todo.listId)}
                busy={tasks.busyId === todo.id}
                onToggle={tasks.toggle}
              />
            ))
          )}
        </Block>
      </ScrollView>
      <ShortcutValueSheet
        shortcut={shortcuts.asking}
        mood={shortcuts.reply?.mood ?? null}
        lastWeightKg={shortcuts.reply?.lastWeightKg ?? null}
        onSubmit={shortcuts.answer}
        onClose={shortcuts.cancelAsk}
      />
      <EventSheet
        event={opened}
        color={opened ? colorOf(opened) : colors.accent}
        calendarName={calendar.calendars.find((item) => item.id === opened?.calendarId)?.name ?? ''}
        onClose={() => setOpened(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 12, gap: 12, paddingBottom: 32 },
  weather: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14 },
  weatherSymbol: { fontSize: 34 },
  weatherTexts: { flex: 1 },
  weatherTemp: { fontSize: 28, fontWeight: '600' },
  weatherPlace: { fontSize: 13 },
  weatherRange: { alignItems: 'flex-end', gap: 2 },
  weatherMax: { fontSize: 13, fontWeight: '600' },
  weatherMin: { fontSize: 12 },
  hint: { fontSize: 13, paddingHorizontal: 4 },
  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcutGap: { flex: 1 },
  block: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingBottom: 6, overflow: 'hidden' },
  blockHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  blockTitle: { fontSize: 15, fontWeight: '600' },
  blockAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  blockActionText: { fontSize: 13, fontWeight: '500' },
  loader: { paddingVertical: 16 },
  message: { fontSize: 14, paddingHorizontal: 16, paddingVertical: 10 },
});

export default TodayScreen;
