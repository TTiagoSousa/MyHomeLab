import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import JarvisMark from '../../components/JarvisMark';
import { useColors } from '../../theme/useColors';

const SUGGESTIONS = ['chat.suggestionEmails', 'chat.suggestionServers', 'chat.suggestionTasks', 'chat.suggestionUpdates'];

const ChatEmpty = ({ onSuggestion }: { onSuggestion: (text: string) => void }) => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <View style={styles.empty}>
      <JarvisMark size={56} />
      <Text style={[styles.title, { color: colors.textStrong }]}>{t('chat.emptyTitle')}</Text>
      <Text style={[styles.hint, { color: colors.textSoft }]}>{t('chat.emptyHint')}</Text>
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((key) => (
          <Pressable
            key={key}
            onPress={() => onSuggestion(t(key))}
            style={({ pressed }) => [
              styles.suggestion,
              { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceHigh : colors.surface },
            ]}
          >
            <Text style={[styles.suggestionText, { color: colors.text }]}>{t(key)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  empty: { flex: 1, justifyContent: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 24 },
  title: { fontSize: 22, fontWeight: '700', marginTop: 12 },
  hint: { fontSize: 15, lineHeight: 22, marginBottom: 16 },
  suggestions: { gap: 8 },
  suggestion: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  suggestionText: { fontSize: 14 },
});

export default ChatEmpty;
