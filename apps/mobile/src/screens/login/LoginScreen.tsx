import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import IconButton from '../../components/IconButton';
import JarvisMark from '../../components/JarvisMark';
import PrimaryButton from '../../components/PrimaryButton';
import TextField from '../../components/TextField';
import { ApiError } from '../../api/client';
import { errorText } from '../../api/errorText';
import { useAuth } from '../../context/AuthContext';
import { useColors } from '../../theme/useColors';
import { isInsecureServer } from '../../utils/insecureServer';
import { appVersion } from '../../utils/version';

const LoginScreen = () => {
  const { t } = useTranslation();
  const colors = useColors();
  const { server: savedServer, lastUsername, signIn } = useAuth();
  const [server, setServer] = useState(savedServer);
  const [username, setUsername] = useState(lastUsername);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setServer(savedServer);
    setUsername(lastUsername);
  }, [savedServer, lastUsername]);

  const submit = async () => {
    if (!server.trim()) {
      setError(t('login.errorServer'));
      return;
    }
    if (!username.trim() || !password) {
      setError(t('login.errorMissing'));
      return;
    }
    if (isInsecureServer(server)) {
      setError(t('login.insecureServer'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(server, username, password);
    } catch (signInError) {
      setError(signInError instanceof ApiError && signInError.status === 401 ? t('login.errorCredentials') : errorText(signInError));
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.screen} behavior='padding'>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps='handled'>
          <View style={styles.brand}>
            <JarvisMark size={44} />
            <Text style={[styles.brandName, { color: colors.textStrong }]}>MyHomeLab</Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.heading}>
              <Text style={[styles.title, { color: colors.textStrong }]}>{t('login.title')}</Text>
              <Text style={[styles.subtitle, { color: colors.textSoft }]}>{t('login.subtitle')}</Text>
            </View>

            <TextField
              label={t('login.server')}
              value={server}
              onChangeText={setServer}
              placeholder={t('login.serverHint')}
              autoCapitalize='none'
              autoCorrect={false}
              keyboardType='url'
              returnKeyType='next'
            />
            {isInsecureServer(server) && (
              <Text style={[styles.warning, { color: colors.attention }]}>{t('login.insecureServer')}</Text>
            )}
            <TextField
              label={t('login.username')}
              value={username}
              onChangeText={setUsername}
              autoCapitalize='none'
              autoCorrect={false}
              autoComplete='username'
              returnKeyType='next'
            />
            <TextField
              label={t('login.password')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize='none'
              autoComplete='password'
              returnKeyType='go'
              onSubmitEditing={submit}
              trailing={
                <IconButton
                  name={showPassword ? 'eyeOff' : 'eye'}
                  label={t(showPassword ? 'login.hidePassword' : 'login.showPassword')}
                  onPress={() => setShowPassword(!showPassword)}
                />
              }
            />

            {error && (
              <View style={[styles.error, { backgroundColor: colors.dangerSoft }]}>
                <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
              </View>
            )}

            <PrimaryButton label={t('login.submit')} onPress={submit} loading={loading} />
          </View>

          <Text style={[styles.version, { color: colors.textFaint }]}>{t('nav.version', { version: appVersion() })}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 20, gap: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  brandName: { fontSize: 20, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 12, padding: 20, gap: 16 },
  heading: { gap: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  warning: { fontSize: 13, lineHeight: 19, marginTop: -8 },
  error: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  errorText: { fontSize: 14, lineHeight: 20 },
  version: { fontSize: 12, textAlign: 'center' },
});

export default LoginScreen;
