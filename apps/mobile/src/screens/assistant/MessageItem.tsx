import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ChatFile } from '../../api/types';
import Icon from '../../components/Icon';
import JarvisMark from '../../components/JarvisMark';
import Markdown from '../../components/markdown/Markdown';
import { actionLine, workingSteps } from '../../hooks/chatSteps';
import type { ChatMessage } from '../../hooks/useAssistant';
import { countKey } from '../../i18n';
import { useColors } from '../../theme/useColors';
import StepList from './StepList';

interface MessageItemProps {
  message: ChatMessage;
  seenBy?: string[];
}

const Files = ({ files }: { files: ChatFile[] }) => {
  const colors = useColors();
  return (
    <View style={styles.files}>
      {files.map((file, index) => (
        <View key={file.id || index} style={[styles.file, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Icon name='attach' color={colors.textFaint} size={14} />
          <Text style={[styles.fileName, { color: colors.textSoft }]} numberOfLines={1}>
            {file.name}
          </Text>
        </View>
      ))}
    </View>
  );
};

const Actions = ({ actions }: { actions: string[] }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.actions}>
      <Pressable onPress={() => setOpen(!open)} hitSlop={6} style={styles.actionsToggle}>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={colors.textFaint} size={18} />
        <Text style={[styles.actionsTitle, { color: colors.textSoft }]}>{t(countKey('chat.actionsDone', actions.length), { count: actions.length })}</Text>
      </Pressable>
      {open &&
        actions.map((action, index) => (
          <Text key={index} selectable style={[styles.action, { color: colors.textSoft }]}>
            {actionLine(action)}
          </Text>
        ))}
    </View>
  );
};

const MessageItem = ({ message, seenBy }: MessageItemProps) => {
  const { t } = useTranslation();
  const colors = useColors();

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        {message.files && message.files.length > 0 && <Files files={message.files} />}
        {message.text ? (
          <View style={[styles.userBubble, { backgroundColor: colors.surfaceHigh, borderColor: colors.border }]}>
            <Text selectable style={[styles.userText, { color: colors.text }]}>
              {message.text}
            </Text>
          </View>
        ) : null}
        {seenBy && (
          <Text style={[styles.heard, { color: seenBy.length ? colors.positive : colors.textFaint }]}>
            {seenBy.length ? t('chat.heardBy', { names: seenBy.join(', ') }) : t('chat.heard')}
          </Text>
        )}
      </View>
    );
  }

  const steps = message.steps ? workingSteps(message.steps) : [];

  return (
    <View style={styles.assistantRow}>
      <View style={styles.author}>
        <JarvisMark size={20} />
        <Text style={[styles.authorName, { color: colors.textStrong }]}>{t('chat.jarvis')}</Text>
      </View>
      {steps.length > 0 && <StepList steps={steps} />}
      {message.text ? <Markdown text={message.text} /> : null}
      {message.files && message.files.length > 0 && <Files files={message.files} />}
      {!steps.length && message.actions && message.actions.length > 0 && <Actions actions={message.actions} />}
    </View>
  );
};

const styles = StyleSheet.create({
  userRow: { alignItems: 'flex-end', gap: 4, marginVertical: 10, paddingLeft: 48 },
  userBubble: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { fontSize: 15, lineHeight: 22 },
  heard: { fontSize: 12 },
  assistantRow: { gap: 10, marginVertical: 10 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  authorName: { fontSize: 14, fontWeight: '600' },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, maxWidth: 220 },
  fileName: { fontSize: 12, flexShrink: 1 },
  actions: { gap: 4 },
  actionsToggle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionsTitle: { fontSize: 13, fontWeight: '500' },
  action: { fontSize: 13, lineHeight: 19, paddingLeft: 22 },
});

export default MessageItem;
