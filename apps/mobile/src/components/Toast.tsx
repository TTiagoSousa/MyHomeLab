import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useColors';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ToastProps {
  message: string | null;
  kind: ToastKind;
  action?: ToastAction;
  onHide: () => void;
}

const VISIBLE_MS = { info: 2200, success: 2200, error: 4500 };

const ACTION_VISIBLE_MS = 5000;

const Toast = ({ message, kind, action, onHide }: ToastProps) => {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => onHide());
    }, action ? ACTION_VISIBLE_MS : VISIBLE_MS[kind]);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  const marker = kind === 'error' ? colors.danger : kind === 'success' ? colors.positive : colors.accent;

  const pressAction = () => {
    action?.onPress();
    onHide();
  };

  return (
    <Animated.View
      pointerEvents={action ? 'box-none' : 'none'}
      style={[
        styles.toast,
        { bottom: insets.bottom + 88, backgroundColor: colors.surface, borderColor: colors.borderStrong, opacity },
      ]}
    >
      <View style={[styles.marker, { backgroundColor: marker }]} />
      <Text style={[styles.text, { color: colors.text }]}>{message}</Text>
      {action ? (
        <Pressable accessibilityRole='button' onPress={pressAction} hitSlop={8} style={styles.action}>
          <Text style={[styles.actionText, { color: colors.accent }]}>{action.label}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    elevation: 6,
  },
  marker: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
  action: { paddingHorizontal: 4, paddingVertical: 2 },
  actionText: { fontSize: 14, fontWeight: '600' },
});

export default Toast;
