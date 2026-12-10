import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import PrimaryButton from './PrimaryButton';
import TextField from './TextField';
import { useColors } from '../theme/useColors';

interface RenameDialogProps {
  visible: boolean;
  initialTitle: string;
  onCancel: () => void;
  onSave: (title: string) => Promise<boolean>;
}

const MAX_TITLE = 120;

const RenameDialog = ({ visible, initialTitle, onCancel, onSave }: RenameDialogProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [title, setTitle] = useState(initialTitle);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setTitle(initialTitle);
  }, [visible, initialTitle]);

  const save = async () => {
    if (!title.trim()) return;
    setSaving(true);
    await onSave(title.trim());
    setSaving(false);
  };

  return (
    <Modal visible={visible} transparent animationType='fade' onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.center} behavior='padding'>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onCancel} />
        <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.textStrong }]}>{t('conversation.renameTitle')}</Text>
          <TextField value={title} onChangeText={setTitle} autoFocus maxLength={MAX_TITLE} onSubmitEditing={save} returnKeyType='done' />
          <View style={styles.buttons}>
            <PrimaryButton compact variant='text' label={t('common.cancel')} onPress={onCancel} />
            <PrimaryButton compact label={t('common.save')} onPress={save} loading={saving} disabled={!title.trim()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  dialog: { borderWidth: 1, borderRadius: 12, padding: 18, gap: 16 },
  title: { fontSize: 17, fontWeight: '600' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});

export default RenameDialog;
