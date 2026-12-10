import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useColors } from '../theme/useColors';

interface TextFieldProps extends TextInputProps {
  label?: string;
  trailing?: ReactNode;
}

const TextField = ({ label, trailing, style, ...props }: TextFieldProps) => {
  const colors = useColors();
  return (
    <View style={styles.wrapper}>
      {label && <Text style={[styles.label, { color: colors.textSoft }]}>{label}</Text>}
      <View style={[styles.box, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSunken }]}>
        <TextInput placeholderTextColor={colors.textFaint} style={[styles.input, { color: colors.text }, style]} {...props} />
        {trailing}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, minHeight: 48, paddingLeft: 12, paddingRight: 4 },
  input: { flex: 1, fontSize: 15, paddingVertical: 10 },
});

export default TextField;
