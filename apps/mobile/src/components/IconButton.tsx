import { Pressable, StyleSheet } from 'react-native';
import Icon, { type IconName } from './Icon';
import { useColors } from '../theme/useColors';

interface IconButtonProps {
  name: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  size?: number;
}

const IconButton = ({ name, label, onPress, disabled, color, size = 22 }: IconButtonProps) => {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.surfaceHigh }, disabled && styles.disabled]}
    >
      <Icon name={name} color={color ?? colors.textSoft} size={size} />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: { width: 40, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
});

export default IconButton;
