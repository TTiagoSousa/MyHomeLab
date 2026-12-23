import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Todo, TodoList } from '../../api/planner';
import AppHeader from '../../components/AppHeader';
import Chip from '../../components/Chip';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useColors } from '../../theme/useColors';
import { addDays, localDayKey, todayKey } from '../../utils/days';
import TodoRow from './TodoRow';
import { TODO_SECTIONS, dueDayKey, dueOn, isOpenTodo, sectionOf } from './todoDates';
import { useTodos } from './useTodos';

type Filter = 'all' | 'today' | string;

type DueChoice = 'none' | 'today' | 'tomorrow';

const DUE_CHOICES: DueChoice[] = ['none', 'today', 'tomorrow'];

type Row =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'todo'; key: string; todo: Todo; nested: boolean }
  | { kind: 'doneToggle'; key: string; count: number };

const listsInOrder = (lists: TodoList[]) => {
  const ids = new Set(lists.map((list) => list.id));
  const top = lists.filter((list) => !list.parentId || !ids.has(list.parentId));
  return top.flatMap((list) => [list, ...lists.filter((child) => child.parentId === list.id)]);
};

const withChildren = (parents: Todo[], all: Todo[], nested = false): { todo: Todo; nested: boolean }[] =>
  parents.flatMap((todo) => [
    { todo, nested },
    ...all.filter((child) => child.parentId === todo.id).map((child) => ({ todo: child, nested: true })),
  ]);

const TodosScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { todos, lists, loading, refreshing, error, busyId, refresh, toggle, add } = useTodos('all');
  const [filter, setFilter] = useState<Filter>('all');
  const [showDone, setShowDone] = useState(false);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<DueChoice>('none');
  const [saving, setSaving] = useState(false);

  const ordered = listsInOrder(lists);
  const today = todayKey();
  const listName = (id: string) => lists.find((list) => list.id === id)?.name ?? '';
  const inFilter = (todo: Todo) => {
    if (filter === 'all') return true;
    if (filter === 'today') {
      if (!isOpenTodo(todo)) return Boolean(todo.completedAt) && localDayKey(new Date(todo.completedAt!)) === today;
      const day = dueDayKey(todo);
      return day !== null && day <= today;
    }
    return todo.listId === filter;
  };

  const visible = todos.filter(inFilter);
  const ids = new Set(visible.map((todo) => todo.id));
  const open = visible.filter(isOpenTodo);
  const done = visible.filter((todo) => !isOpenTodo(todo));
  const topOpen = open.filter((todo) => !todo.parentId || !ids.has(todo.parentId));

  const rows: Row[] = [];
  for (const section of TODO_SECTIONS) {
    const parents = topOpen.filter((todo) => sectionOf(todo, today) === section);
    if (!parents.length) continue;
    rows.push({ kind: 'header', key: `h-${section}`, label: t(`todos.sections.${section}`) });
    for (const item of withChildren(parents, open)) rows.push({ kind: 'todo', key: item.todo.id, ...item });
  }
  if (done.length) {
    rows.push({ kind: 'doneToggle', key: 'done', count: done.length });
    if (showDone) for (const todo of done) rows.push({ kind: 'todo', key: todo.id, todo, nested: false });
  }

  const targetList = filter !== 'all' && filter !== 'today' ? filter : ordered[0]?.id;
  const dueDay = due === 'today' ? today : due === 'tomorrow' ? addDays(today, 1) : null;

  const submit = async () => {
    const text = title.trim();
    if (!text || !targetList || saving) return;
    setSaving(true);
    const created = await add({ listId: targetList, title: text, ...dueOn(dueDay) });
    setSaving(false);
    if (created) setTitle('');
  };

  const pickFilter = (next: Filter) => {
    setFilter(next);
    setDue(next === 'today' ? 'today' : 'none');
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'header') {
      return <Text style={[styles.section, { color: colors.textFaint }]}>{item.label}</Text>;
    }
    if (item.kind === 'doneToggle') {
      return (
        <Pressable
          accessibilityRole='button'
          accessibilityState={{ expanded: showDone }}
          onPress={() => setShowDone(!showDone)}
          style={styles.doneToggle}
        >
          <Icon name={showDone ? 'chevronDown' : 'chevronRight'} size={18} color={colors.textFaint} />
          <Text style={[styles.section, styles.doneText, { color: colors.textFaint }]}>
            {t('todos.done', { count: item.count })}
          </Text>
        </Pressable>
      );
    }
    return (
      <TodoRow
        todo={item.todo}
        nested={item.nested}
        busy={busyId === item.todo.id}
        listName={filter === 'all' || filter === 'today' ? listName(item.todo.listId) : undefined}
        onToggle={toggle}
      />
    );
  };

  const empty = loading ? (
    <View style={styles.empty}>
      <ActivityIndicator color={colors.accent} />
    </View>
  ) : (
    <View style={styles.empty}>
      <Icon name='todos' size={32} color={colors.textFaint} />
      <Text style={[styles.emptyText, { color: colors.textSoft }]}>{error || t('todos.empty')}</Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <KeyboardAvoidingView style={styles.screen} behavior='padding'>
        <AppHeader title={t('tabs.todos')} />
        <View style={[styles.filters, { borderBottomColor: colors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Chip label={t('todos.filters.all')} active={filter === 'all'} onPress={() => pickFilter('all')} />
            <Chip label={t('todos.filters.today')} active={filter === 'today'} onPress={() => pickFilter('today')} />
            {ordered.map((list) => (
              <Chip
                key={list.id}
                label={list.name}
                color={list.color}
                active={filter === list.id}
                onPress={() => pickFilter(list.id)}
              />
            ))}
          </ScrollView>
        </View>
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          ListEmptyComponent={empty}
          contentContainerStyle={rows.length ? styles.listPad : styles.grow}
          keyboardShouldPersistTaps='handled'
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.accent]} tintColor={colors.accent} />
          }
        />
        {targetList ? (
          <View style={[styles.composer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
            <View style={styles.dueRow}>
              {DUE_CHOICES.map((choice) => (
                <Chip key={choice} label={t(`todos.due.${choice}`)} active={due === choice} onPress={() => setDue(choice)} />
              ))}
              <Text style={[styles.target, { color: colors.textFaint }]} numberOfLines={1}>
                {listName(targetList)}
              </Text>
            </View>
            <View style={[styles.inputBox, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSunken }]}>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t('todos.newPlaceholder')}
                placeholderTextColor={colors.textFaint}
                style={[styles.input, { color: colors.text }]}
                returnKeyType='done'
                onSubmitEditing={submit}
                submitBehavior='submit'
                maxLength={300}
              />
              {saving ? (
                <ActivityIndicator color={colors.accent} style={styles.spinner} />
              ) : (
                <IconButton name='plus' label={t('todos.add')} onPress={submit} disabled={!title.trim()} color={colors.accent} />
              )}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  filters: { borderBottomWidth: StyleSheet.hairlineWidth },
  filterRow: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  listPad: { paddingBottom: 16 },
  grow: { flexGrow: 1 },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  doneToggle: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingTop: 12 },
  doneText: { paddingLeft: 4, paddingTop: 0, paddingBottom: 0 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  emptyText: { fontSize: 14, textAlign: 'center' },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 10, gap: 8 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  target: { flex: 1, fontSize: 12, textAlign: 'right' },
  inputBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, minHeight: 46, paddingLeft: 12, paddingRight: 4 },
  input: { flex: 1, fontSize: 15, paddingVertical: 8 },
  spinner: { width: 40 },
});

export default TodosScreen;
