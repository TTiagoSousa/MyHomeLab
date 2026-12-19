import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useTab } from '../context/TabContext';
import AssistantScreen from '../screens/assistant/AssistantScreen';
import ConversationsScreen from '../screens/conversations/ConversationsScreen';
import MailScreen from '../screens/mail/MailScreen';
import ShortcutScreen from '../screens/shortcuts/ShortcutScreen';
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
      {tab === 'shortcutTwo' && (
        <View style={styles.page}>
          <ShortcutScreen tab={tab} />
        </View>
      )}
      <TabBar />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { flex: 1 },
  hidden: { display: 'none' },
});

export default MainTabs;
