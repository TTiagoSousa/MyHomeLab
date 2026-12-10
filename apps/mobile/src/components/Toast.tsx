import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useColors';

export type ToastKind = 'info' | 'success' | 'error';

interface ToastProps {
  message: string | null;
  kind: ToastKind;
  onHide: () => void;
}

const VISIBLE_MS = { info: 2200, success: 2200, error: 4500 };

const Toast = ({ message, kind, onHide }: ToastProps) => {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => onHide());
    }, VISIBLE_MS[kind]);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  const marker = kind === 'error' ? colors.danger : kind === 'success' ? colors.positive : colors.accent;

  return (
    <Animated.View
      pointerEvents='none'
      style={[
        styles.toast,
        { bottom: insets.bottom + 88, backgroundColor: colors.surface, borderColor: colors.borderStrong, opacity },
      ]}
    >
      <View style={[styles.marker, { backgroundColor: marker }]} />
      <Text style={[styles.text, { color: colors.text }]}>{message}</Text>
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
});

export default Toast;
