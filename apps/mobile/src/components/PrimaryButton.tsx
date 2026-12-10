import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from './Icon';
import { useColors } from '../theme/useColors';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'solid' | 'outline' | 'text' | 'danger';
  compact?: boolean;
}

const PrimaryButton = ({ label, onPress, icon, loading, disabled, variant = 'solid', compact }: PrimaryButtonProps) => {
  const colors = useColors();
  const foreground =
    variant === 'solid' ? colors.onAccent : variant === 'danger' ? colors.danger : variant === 'outline' ? colors.text : colors.accent;

  return (
    <Pressable
      accessibilityRole='button'
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        variant === 'solid' && { backgroundColor: colors.accent },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
        variant === 'danger' && { borderWidth: 1, borderColor: colors.border },
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.content}>
        {loading ? <ActivityIndicator size='small' color={foreground} /> : icon && <Icon name={icon} color={foreground} size={18} />}
        <Text style={[styles.label, compact && styles.compactLabel, { color: foreground }]}>{label}</Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 8, paddingHorizontal: 18, justifyContent: 'center' },
  compact: { minHeight: 40, paddingHorizontal: 14 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { fontSize: 15, fontWeight: '600' },
  compactLabel: { fontSize: 14 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
});

export default PrimaryButton;
