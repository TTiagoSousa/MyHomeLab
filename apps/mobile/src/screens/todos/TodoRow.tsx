import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Todo } from '../../api/planner';
import Icon from '../../components/Icon';
import { useColors } from '../../theme/useColors';
import { shortDay, timeLabel, todayKey } from '../../utils/days';
import { dueDayKey, isOpenTodo } from './todoDates';

interface TodoRowProps {
  todo: Todo;
  listName?: string;
  nested?: boolean;
  busy?: boolean;
  onToggle: (todo: Todo) => void;
}

const TodoRow = ({ todo, listName, nested, busy, onToggle }: TodoRowProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const open = isOpenTodo(todo);
  const day = dueDayKey(todo);
  const overdue = open && day !== null && day < todayKey();
  const due = day ? `${shortDay(day)}${todo.dueAllDay || !todo.dueAt ? '' : ` ${timeLabel(todo.dueAt)}`}` : '';
  const meta = [listName, due].filter(Boolean).join('  ·  ');

  return (
    <View style={[styles.row, nested && styles.nested]}>
      <Pressable
        accessibilityRole='checkbox'
        accessibilityState={{ checked: !open, busy }}
        accessibilityLabel={open ? t('todos.markDone', { title: todo.title }) : t('todos.markOpen', { title: todo.title })}
        onPress={() => onToggle(todo)}
        disabled={busy}
        hitSlop={8}
        style={({ pressed }) => [styles.check, pressed && { backgroundColor: colors.surfaceHigh }]}
      >
        <Icon name={open ? 'circle' : 'checkCircle'} size={22} color={open ? colors.textFaint : colors.positive} />
      </Pressable>
      <View style={styles.texts}>
        <Text
          style={[styles.title, { color: open ? colors.text : colors.textFaint }, !open && styles.doneTitle]}
          numberOfLines={2}
        >
          {todo.title}
        </Text>
        {meta ? (
          <Text style={[styles.meta, { color: overdue ? colors.danger : colors.textFaint }]} numberOfLines={1}>
            {overdue ? `${meta}  ·  ${t('todos.overdue')}` : meta}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingRight: 16, paddingLeft: 8 },
  nested: { paddingLeft: 36 },
  check: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15 },
  doneTitle: { textDecorationLine: 'line-through' },
  meta: { fontSize: 12 },
});

export default TodoRow;
