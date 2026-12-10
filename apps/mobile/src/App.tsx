import './i18n';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './context/AuthContext';
import { NoticeProvider } from './context/NoticeContext';
import RootNavigator from './navigation/RootNavigator';

const App = () => {
  const scheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
      <NoticeProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </NoticeProvider>
    </SafeAreaProvider>
  );
};

export default App;
