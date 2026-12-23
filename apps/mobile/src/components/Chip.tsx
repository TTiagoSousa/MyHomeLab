import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '../theme/useColors';

interface ChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
  color?: string | null;
}

const Chip = ({ label, active, onPress, color }: ChipProps) => {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: active ? colors.accent : colors.border,
          backgroundColor: active ? colors.accentSoft : pressed ? colors.surfaceHigh : colors.surface,
        },
      ]}
    >
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.label, { color: active ? colors.accentBright : colors.textSoft }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 220,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: 13, fontWeight: '500' },
});

export default Chip;
