import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Conversation } from '../api/types';
import RenameDialog from '../components/RenameDialog';
import { useConversations } from '../context/ConversationsContext';

export const useConversationActions = () => {
  const { t } = useTranslation();
  const { renameConversation, deleteConversation } = useConversations();
  const [renaming, setRenaming] = useState<Conversation | null>(null);

  const confirmDelete = (conversation: Conversation) =>
    Alert.alert(t('conversation.deleteTitle'), t('conversation.deleteText', { title: conversation.title }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('conversation.deleteConfirm'), style: 'destructive', onPress: () => deleteConversation(conversation.id) },
    ]);

  const openActions = (conversation: Conversation) =>
    Alert.alert(conversation.title, undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('conversation.delete'), style: 'destructive', onPress: () => confirmDelete(conversation) },
      { text: t('conversation.rename'), onPress: () => setRenaming(conversation) },
    ], { cancelable: true });

  const saveRename = async (title: string) => {
    if (!renaming) return false;
    const saved = await renameConversation(renaming.id, title);
    if (saved) setRenaming(null);
    return saved;
  };

  const dialog = (
    <RenameDialog visible={renaming !== null} initialTitle={renaming?.title ?? ''} onCancel={() => setRenaming(null)} onSave={saveRename} />
  );

  return { openActions, dialog };
};
