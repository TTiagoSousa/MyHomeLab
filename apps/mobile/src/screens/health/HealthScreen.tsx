import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useColors } from '../../theme/useColors';
import { addDays, dayTitle, todayKey } from '../../utils/days';
import { KIND_COLORS, clockOf, duration, healthRows } from './healthRows';
import { useHealthDay } from './useHealthDay';

const WATER = [250, 500];

const HealthScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const today = todayKey();
  const [day, setDay] = useState(today);
  const { data, loading, refreshing, error, busy, refresh, drink, dose } = useHealthDay(day);
  const isToday = day === today;
  const summary = data?.summary;
  const share = summary ? Math.min(1, summary.waterMl / Math.max(1, summary.waterGoalMl)) : 0;
  const rows = data ? healthRows(t, data.items) : [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader
        title={t('tabs.health')}
        subtitle={isToday ? t('healthDay.today') : dayTitle(day)}
        right={
          <>
            <IconButton name='chevronLeft' label={t('healthDay.previous')} onPress={() => setDay(addDays(day, -1))} />
            <IconButton name='chevronRight' label={t('healthDay.next')} disabled={isToday} onPress={() => setDay(addDays(day, 1))} />
            {!isToday ? <IconButton name='today' label={t('healthDay.backToToday')} onPress={() => setDay(today)} /> : null}
          </>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.accent]} tintColor={colors.accent} />}
      >
        {loading && !data ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : null}
        {error ? <Text style={[styles.message, { color: colors.danger }]}>{error}</Text> : null}

        {summary ? (
          <View style={[styles.block, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.waterHead}>
              <Text style={[styles.blockTitle, { color: colors.textStrong }]}>{t('healthDay.kinds.WATER')}</Text>
              <Text style={[styles.soft, { color: colors.textSoft }]}>
                {t('healthDay.waterValue', { ml: summary.waterMl, goal: summary.waterGoalMl })}
              </Text>
            </View>
            <View style={[styles.bar, { backgroundColor: colors.surfaceSunken }]}>
              <View style={[styles.barFill, { width: `${Math.round(share * 100)}%`, backgroundColor: KIND_COLORS.WATER }]} />
            </View>
            <View style={styles.quick}>
              {WATER.map((ml) => (
                <Pressable
                  key={ml}
                  accessibilityRole='button'
                  disabled={busy === `water|${ml}`}
                  onPress={() => drink(ml)}
                  style={({ pressed }) => [styles.quickButton, { borderColor: KIND_COLORS.WATER, opacity: pressed || busy === `water|${ml}` ? 0.6 : 1 }]}
                >
                  <Icon name='water' size={16} color={KIND_COLORS.WATER} />
                  <Text style={[styles.quickText, { color: colors.text }]}>{t('healthDay.addWater', { ml })}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.tiles}>
              {[
                { key: 'sleep', value: summary.sleepMin != null ? duration(summary.sleepMin) : '—' },
                { key: 'steps', value: summary.steps != null ? summary.steps.toLocaleString() : '—' },
                { key: 'doses', value: summary.dosesPlanned ? `${summary.dosesTaken}/${summary.dosesPlanned}` : '—' },
                { key: 'workout', value: summary.workoutMin != null ? t('healthDay.minutes', { count: summary.workoutMin }) : '—' },
              ].map((tile) => (
                <View key={tile.key} style={[styles.tile, { borderColor: colors.border }]}>
                  <Text style={[styles.tileLabel, { color: colors.textSoft }]}>{t(`healthDay.summary.${tile.key}`)}</Text>
                  <Text style={[styles.tileValue, { color: colors.textStrong }]}>{tile.value}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {data ? (
          <View style={[styles.block, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.blockTitle, { color: colors.textStrong }]}>{t('healthDay.timeline')}</Text>
            {rows.length === 0 ? <Text style={[styles.soft, { color: colors.textFaint }]}>{t('healthDay.empty')}</Text> : null}
            {rows.map((row) => {
              const open = row.item.kind === 'DOSE' && isToday && row.item.ref && row.item.at && ['DUE', 'MISSED', 'PENDING'].includes(row.item.state ?? '');
              const doseKey = `${row.item.ref}|${row.item.at}`;
              return (
                <View key={row.key} style={[styles.row, { borderTopColor: colors.border }]}>
                  <Text style={[styles.time, { color: colors.textSoft }]}>{clockOf(row.item.at) || '—'}</Text>
                  <View style={[styles.dot, { backgroundColor: KIND_COLORS[row.item.kind] }]} />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.textStrong }]} numberOfLines={1}>
                      {row.title}
                    </Text>
                    {row.detail ? (
                      <Text style={[styles.soft, { color: colors.textSoft }]} numberOfLines={2}>
                        {row.detail}
                      </Text>
                    ) : null}
                    {open ? (
                      <View style={styles.doseActions}>
                        <Pressable
                          accessibilityRole='button'
                          disabled={busy === doseKey}
                          onPress={() => dose(row.item.ref!, 'TAKEN', row.item.at!)}
                          style={[styles.doseButton, { backgroundColor: colors.accent }]}
                        >
                          <Text style={[styles.doseText, { color: colors.onAccent }]}>{t('health.take')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole='button'
                          disabled={busy === doseKey}
                          onPress={() => dose(row.item.ref!, 'SKIPPED', row.item.at!)}
                          style={[styles.doseButton, { borderColor: colors.borderStrong, borderWidth: 1 }]}
                        >
                          <Text style={[styles.doseText, { color: colors.text }]}>{t('health.skip')}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {data?.note ? (
          <View style={[styles.block, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.blockTitle, { color: colors.textStrong }]}>{t('healthDay.note')}</Text>
            <Text style={[styles.note, { color: colors.text }]}>{data.note.text}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 12, gap: 12, paddingBottom: 32 },
  loader: { paddingVertical: 16 },
  message: { fontSize: 14, paddingHorizontal: 4 },
  block: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 10 },
  blockTitle: { fontSize: 15, fontWeight: '600' },
  waterHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  soft: { fontSize: 13 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  quick: { flexDirection: 'row', gap: 8 },
  quickButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: 10, borderWidth: 1 },
  quickText: { fontSize: 14, fontWeight: '500' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '47%', flexGrow: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  tileLabel: { fontSize: 12 },
  tileValue: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  time: { width: 44, fontSize: 13, fontVariant: ['tabular-nums'] },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  doseActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  doseButton: { paddingHorizontal: 14, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  doseText: { fontSize: 13, fontWeight: '600' },
  note: { fontSize: 14, lineHeight: 20 },
});

export default HealthScreen;
