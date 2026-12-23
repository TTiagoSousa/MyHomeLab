import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import { createCalendarEvent, type CalendarItem } from '../../api/planner';
import Chip from '../../components/Chip';
import IconButton from '../../components/IconButton';
import PrimaryButton from '../../components/PrimaryButton';
import TextField from '../../components/TextField';
import { useColors } from '../../theme/useColors';
import { addDays, dayDate, dayTitle, parseTime } from '../../utils/days';
import { calendarDot } from './calendarLook';

interface EventFormProps {
  day: string | null;
  calendars: CalendarItem[];
  onClose: () => void;
  onSaved: () => void;
}

const atTime = (day: string, time: { hours: number; minutes: number }) => {
  const date = dayDate(day);
  date.setHours(time.hours, time.minutes, 0, 0);
  return date;
};

const nextHour = () => `${String((new Date().getHours() + 1) % 24).padStart(2, '0')}:00`;

const EventForm = ({ day, calendars, onClose, onSaved }: EventFormProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const writable = calendars.filter((calendar) => !calendar.readOnly);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [calendarId, setCalendarId] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!day) return;
    const first = nextHour();
    setTitle('');
    setLocation('');
    setAllDay(false);
    setStart(first);
    setEnd(`${String((Number(first.slice(0, 2)) + 1) % 24).padStart(2, '0')}:00`);
    setCalendarId((current) => (writable.some((calendar) => calendar.id === current) ? current : writable[0]?.id ?? ''));
    setError('');
  }, [day]);

  const times = () => {
    if (!day) return null;
    if (allDay) return { startAt: day, endAt: addDays(day, 1) };
    const from = parseTime(start);
    const to = parseTime(end);
    if (!from || !to) return null;
    const startAt = atTime(day, from);
    const endAt = atTime(day, to);
    if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);
    return { startAt: startAt.toISOString(), endAt: endAt.toISOString() };
  };

  const save = async () => {
    const range = times();
    if (!title.trim() || !calendarId) return;
    if (!range) {
      setError(t('calendar.form.badTime'));
      return;
    }
    setSaving(true);
    try {
      await createCalendarEvent({ calendarId, title: title.trim(), location: location.trim() || null, allDay, ...range });
      onSaved();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={day !== null} animationType='slide' onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}
        behavior='padding'
      >
        <View style={[styles.head, { borderBottomColor: colors.border }]}>
          <IconButton name='close' label={t('common.cancel')} onPress={onClose} color={colors.text} />
          <View style={styles.headText}>
            <Text style={[styles.headTitle, { color: colors.textStrong }]}>{t('calendar.form.title')}</Text>
            {day ? <Text style={[styles.headDay, { color: colors.textFaint }]}>{dayTitle(day)}</Text> : null}
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps='handled'>
          {writable.length === 0 ? (
            <Text style={[styles.note, { color: colors.textSoft }]}>{t('calendar.form.noCalendar')}</Text>
          ) : (
            <>
              <TextField
                label={t('calendar.form.name')}
                value={title}
                onChangeText={setTitle}
                autoFocus
                maxLength={300}
                placeholder={t('calendar.form.namePlaceholder')}
              />
              <View style={[styles.switchRow, { borderColor: colors.border }]}>
                <Text style={[styles.switchLabel, { color: colors.text }]}>{t('calendar.allDay')}</Text>
                <Switch
                  value={allDay}
                  onValueChange={setAllDay}
                  trackColor={{ true: colors.accent, false: colors.borderStrong }}
                  thumbColor={colors.textStrong}
                />
              </View>
              {!allDay && (
                <View style={styles.times}>
                  <View style={styles.time}>
                    <TextField
                      label={t('calendar.form.start')}
                      value={start}
                      onChangeText={setStart}
                      keyboardType='numbers-and-punctuation'
                      maxLength={5}
                      placeholder='09:00'
                    />
                  </View>
                  <View style={styles.time}>
                    <TextField
                      label={t('calendar.form.end')}
                      value={end}
                      onChangeText={setEnd}
                      keyboardType='numbers-and-punctuation'
                      maxLength={5}
                      placeholder='10:00'
                    />
                  </View>
                </View>
              )}
              <TextField
                label={t('calendar.form.location')}
                value={location}
                onChangeText={setLocation}
                maxLength={300}
              />
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { color: colors.textSoft }]}>{t('calendar.form.calendar')}</Text>
                <View style={styles.chips}>
                  {writable.map((calendar) => (
                    <Chip
                      key={calendar.id}
                      label={calendar.name}
                      color={calendarDot(calendar)}
                      active={calendar.id === calendarId}
                      onPress={() => setCalendarId(calendar.id)}
                    />
                  ))}
                </View>
              </View>
              {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
            </>
          )}
        </ScrollView>
        {writable.length > 0 && (
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <PrimaryButton
              label={t('calendar.form.save')}
              icon='check'
              onPress={save}
              loading={saving}
              disabled={!title.trim() || !calendarId}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 56, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  headText: { flex: 1, paddingHorizontal: 4 },
  headTitle: { fontSize: 16, fontWeight: '600' },
  headDay: { fontSize: 12, marginTop: 1 },
  body: { padding: 16, gap: 16 },
  note: { fontSize: 14, lineHeight: 20 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 8,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 48,
  },
  switchLabel: { fontSize: 15 },
  times: { flexDirection: 'row', gap: 12 },
  time: { flex: 1 },
  group: { gap: 8 },
  groupLabel: { fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
});

export default EventForm;
