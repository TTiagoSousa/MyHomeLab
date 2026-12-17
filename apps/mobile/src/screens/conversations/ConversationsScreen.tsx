import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Conversation } from '../../api/types';
import AppHeader from '../../components/AppHeader';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import { useConversations } from '../../context/ConversationsContext';
import { useTab } from '../../context/TabContext';
import { useConversationActions } from '../../hooks/useConversationActions';
import { useColors } from '../../theme/useColors';
import { DAY_GROUPS, dayGroupOf, shortDate } from '../../utils/dates';

const matches = (conversation: Conversation, query: string) => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [conversation.title, conversation.taskKey ?? ''].some((text) => text.toLocaleLowerCase().includes(needle));
};

const ConversationsScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { setTab } = useTab();
  const { conversations, loading, activeId, answeringIds, hasMore, showMore, openConversation, startConversation, fetchConversations } = useConversations();
  const { openActions, dialog } = useConversationActions();
  const [query, setQuery] = useState('');

  useEffect(() => {
    fetchConversations();
  }, []);

  const visible = conversations.filter((conversation) => matches(conversation, query));
  const groups = DAY_GROUPS.map((group) => ({
    group,
    items: visible.filter((conversation) => dayGroupOf(conversation.lastMessageAt) === group),
  })).filter((entry) => entry.items.length);

  const select = (conversation: Conversation) => {
    openConversation(conversation.id);
    setTab('chat');
  };

  const startNew = () => {
    startConversation();
    setTab('chat');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <AppHeader title={t('tabs.conversations')} right={<IconButton name='newChat' label={t('conversation.new')} onPress={startNew} />} />
      <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name='search' color={colors.textFaint} size={18} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('conversations.search')}
          placeholderTextColor={colors.textFaint}
          style={[styles.searchInput, { color: colors.text }]}
          returnKeyType='search'
          autoCorrect={false}
        />
        {query.length > 0 && <IconButton name='close' label={t('conversations.clear')} onPress={() => setQuery('')} size={18} />}
      </View>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps='handled'>
        {loading && conversations.length === 0 && <ActivityIndicator color={colors.accent} style={styles.loading} />}
        {!loading && conversations.length === 0 && (
          <Text style={[styles.empty, { color: colors.textFaint }]}>{t('nav.noConversations')}</Text>
        )}
        {conversations.length > 0 && visible.length === 0 && (
          <Text style={[styles.empty, { color: colors.textFaint }]}>{t('conversations.noMatch', { query: query.trim() })}</Text>
        )}
        {groups.map(({ group, items }) => (
          <View key={group} style={styles.group}>
            <Text style={[styles.groupTitle, { color: colors.textFaint }]}>{t(`nav.groups.${group}`)}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {items.map((conversation, index) => {
                const active = conversation.id === activeId;
                const answering = answeringIds.includes(conversation.id);
                return (
                  <Pressable
                    key={conversation.id}
                    onPress={() => select(conversation)}
                    onLongPress={() => openActions(conversation)}
                    style={({ pressed }) => [
                      styles.item,
                      index > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
                      active && { backgroundColor: colors.accentSoft },
                      pressed && !active && { backgroundColor: colors.surfaceHigh },
                    ]}
                  >
                    <View style={styles.itemText}>
                      <Text style={[styles.itemTitle, { color: active ? colors.textStrong : colors.text }]} numberOfLines={1}>
                        {conversation.title}
                      </Text>
                      <Text style={[styles.itemMeta, { color: answering ? colors.accent : colors.textFaint }]} numberOfLines={1}>
                        {[conversation.taskKey, answering ? t('nav.answering') : null, shortDate(conversation.lastMessageAt)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <IconButton name='more' label={t('conversation.actions')} onPress={() => openActions(conversation)} size={18} color={colors.textFaint} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        {hasMore && !query.trim() && (
          <Pressable onPress={showMore} style={styles.more} hitSlop={6}>
            <Text style={[styles.moreText, { color: colors.accent }]}>{t('nav.showMore')}</Text>
          </Pressable>
        )}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingLeft: 12,
    paddingRight: 4,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 16 },
  loading: { marginTop: 24 },
  empty: { fontSize: 14, lineHeight: 20, paddingTop: 20 },
  group: { marginTop: 16 },
  groupTitle: { fontSize: 12, fontWeight: '600', paddingHorizontal: 4, paddingBottom: 6 },
  card: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, minHeight: 56 },
  itemText: { flex: 1, paddingVertical: 9 },
  itemTitle: { fontSize: 15, fontWeight: '500' },
  itemMeta: { fontSize: 12, marginTop: 2 },
  more: { paddingHorizontal: 4, paddingVertical: 14 },
  moreText: { fontSize: 14, fontWeight: '600' },
});

export default ConversationsScreen;
