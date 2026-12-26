import { useEffect } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { ChatTurn } from '../../api/types';
import AppHeader from '../../components/AppHeader';
import IconButton from '../../components/IconButton';
import { useConversations } from '../../context/ConversationsContext';
import { actionLine } from '../../hooks/chatSteps';
import { useAssistant } from '../../hooks/useAssistant';
import { useChatApprovals } from '../../hooks/useChatApprovals';
import { useChatPermissions } from '../../hooks/useChatPermissions';
import { useChatTurn } from '../../hooks/useChatTurn';
import { useAppActive } from '../../hooks/useAppActive';
import { useConversationActions } from '../../hooks/useConversationActions';
import i18n from '../../i18n';
import { useColors } from '../../theme/useColors';
import type { ApprovalActions } from './ApprovalCard';
import ApprovalCard from './ApprovalCard';
import ChatEmpty from './ChatEmpty';
import Composer from './Composer';
import MessageItem from './MessageItem';
import StepList from './StepList';

const statusText = (turn: ChatTurn | null, hasSteps: boolean, stopping: boolean) => {
  if (stopping) return i18n.t('turn.stopping');
  if (turn?.running && turn.queued) {
    return turn.busyWith?.length
      ? i18n.t('turn.queuedBehind', { position: turn.position ?? 1, busyWith: turn.busyWith.join(', ') })
      : i18n.t('turn.queued', { position: turn.position ?? 1 });
  }
  if (hasSteps) return i18n.t('turn.working');
  const lastAction = turn?.actions?.[turn.actions.length - 1];
  if (lastAction) return i18n.t('turn.workingOn', { action: actionLine(lastAction) });
  return i18n.t('turn.thinking');
};

const AssistantScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { conversations, activeId, openConversation, startConversation } = useConversations();
  const { openActions, dialog } = useConversationActions();

  const { messages, busy, fetching, unsent, sendMessage, continueAfterCard, turnEnded, refresh } = useAssistant(activeId, openConversation);
  const { approvals, busyId, fetchApprovals, approveApproval, rejectApproval } = useChatApprovals(activeId);
  const { turn, steps, stopping, stopTurn } = useChatTurn(activeId, busy);
  const { mode, allow, setMode, forgetRules } = useChatPermissions(activeId, messages.length + (turn?.mode === 'auto' ? 1000 : 0));

  const activeConversation = conversations.find((conversation) => conversation.id === activeId);
  const waitingIds = steps.filter((step) => step.status === 'waiting' && step.approvalId).map((step) => step.approvalId as string);

  useEffect(() => {
    if (waitingIds.some((id) => !approvals.some((approval) => approval.id === id))) fetchApprovals();
  }, [waitingIds.join(',')]);

  useEffect(() => {
    if (!busy) fetchApprovals();
  }, [messages.length, busy]);

  useEffect(() => {
    if (turn && !turn.running) turnEnded();
  }, [turn?.running]);

  useAppActive(() => {
    refresh();
    fetchApprovals();
  });

  const approveAndContinue = async (id: string, remember = false) => {
    const done = await approveApproval(id, remember);
    if (done && done.status !== 'REJECTED') continueAfterCard(id, done.conversationId);
  };

  const approvalActions: ApprovalActions = {
    approvals,
    busyId,
    onApprove: (id) => void approveAndContinue(id),
    onApproveAlways: (id) => void approveAndContinue(id, true),
    onReject: (id) => void rejectApproval(id),
  };

  const inlineApprovals = new Set(steps.map((step) => step.approvalId).filter(Boolean));
  const looseApprovals = approvals.filter((approval) => approval.status === 'PENDING' && !inlineApprovals.has(approval.id));
  const reversed = [...messages].reverse();
  const empty = messages.length === 0 && !busy && !fetching;

  const live = (
    <View style={styles.live}>
      {looseApprovals.map((approval) => (
        <View key={approval.id} style={styles.loose}>
          <Text style={[styles.looseLabel, { color: colors.attention }]}>{t('approvals.label')}</Text>
          <ApprovalCard approval={approval} actions={approvalActions} />
          <Text style={[styles.looseHint, { color: colors.textFaint }]}>{t('approvals.hint')}</Text>
        </View>
      ))}
      {busy && steps.length > 0 && <StepList steps={steps} live actions={approvalActions} />}
      {busy && (
        <View style={styles.thinking}>
          <ActivityIndicator size='small' color={colors.accent} />
          <Text style={[styles.thinkingText, { color: colors.textSoft }]} numberOfLines={2}>
            {statusText(turn, steps.length > 0, stopping)}
          </Text>
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <KeyboardAvoidingView style={styles.screen} behavior='padding'>
        <AppHeader
          title={t('tabs.assistantTitle')}
          subtitle={
            activeConversation
              ? [activeConversation.taskKey, activeConversation.title].filter(Boolean).join(' · ')
              : t('conversation.new')
          }
          right={
            <>
              {activeConversation && (
                <IconButton name='more' label={t('conversation.actions')} onPress={() => openActions(activeConversation)} />
              )}
              <IconButton name='newChat' label={t('conversation.new')} onPress={startConversation} disabled={!activeId} />
            </>
          }
        />

        {fetching && messages.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : empty && looseApprovals.length === 0 ? (
          <ChatEmpty onSuggestion={(text) => void sendMessage(text)} />
        ) : (
          <FlatList
            inverted
            data={reversed}
            keyExtractor={(message) => message.id}
            renderItem={({ item }) => (
              <MessageItem
                message={item}
                seenBy={item.role === 'user' && busy ? turn?.messages?.find((heard) => heard.id === item.id)?.seenBy : undefined}
              />
            )}
            ListHeaderComponent={live}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps='handled'
          />
        )}

        <Composer
          busy={busy}
          canSendWhileBusy={Boolean(activeId)}
          stopping={stopping}
          showMode={Boolean(activeId)}
          mode={mode}
          rulesCount={allow.length}
          unsent={unsent}
          onSend={(text, files) => void sendMessage(text, files)}
          onStop={() => void stopTurn()}
          onMode={(option) => void setMode(option)}
          onForgetRules={() => void forgetRules()}
        />
      </KeyboardAvoidingView>
      {dialog}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingVertical: 12 },
  live: { gap: 12 },
  loose: { gap: 6, marginVertical: 6 },
  looseLabel: { fontSize: 12, fontWeight: '600' },
  looseHint: { fontSize: 12 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  thinkingText: { flex: 1, fontSize: 14 },
});

export default AssistantScreen;
