import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import UpdateBanner from '../components/UpdateBanner';
import { useTab } from '../context/TabContext';
import AssistantScreen from '../screens/assistant/AssistantScreen';
import CalendarScreen from '../screens/calendar/CalendarScreen';
import HealthScreen from '../screens/health/HealthScreen';
import ConversationsScreen from '../screens/conversations/ConversationsScreen';
import MailScreen from '../screens/mail/MailScreen';
import ShortcutsScreen from '../screens/shortcuts/ShortcutsScreen';
import TodayScreen from '../screens/today/TodayScreen';
import TodosScreen from '../screens/todos/TodosScreen';
import { useColors } from '../theme/useColors';
import TabBar from './TabBar';

const MainTabs = () => {
  const colors = useColors();
  const { tab, setTab } = useTab();

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'chat') return false;
      setTab('chat');
      return true;
    });
    return () => subscription.remove();
  }, [tab]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.page, tab !== 'chat' && styles.hidden]}>
        <AssistantScreen />
      </View>
      {tab === 'conversations' && (
        <View style={styles.page}>
          <ConversationsScreen />
        </View>
      )}
      {tab === 'mail' && (
        <View style={styles.page}>
          <MailScreen />
        </View>
      )}
      {tab === 'shortcuts' && (
        <View style={styles.page}>
          <ShortcutsScreen />
        </View>
      )}
      {tab === 'today' && (
        <View style={styles.page}>
          <TodayScreen />
        </View>
      )}
      {tab === 'health' && (
        <View style={styles.page}>
          <HealthScreen />
        </View>
      )}
      {tab === 'calendar' && (
        <View style={styles.page}>
          <CalendarScreen />
        </View>
      )}
      {tab === 'todos' && (
        <View style={styles.page}>
          <TodosScreen />
        </View>
      )}
      <View style={styles.update}>
        <UpdateBanner />
      </View>
      <TabBar />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { flex: 1 },
  hidden: { display: 'none' },
  update: { paddingHorizontal: 12 },
});

export default MainTabs;
