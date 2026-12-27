import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View, useColorScheme } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { startBackgroundAlerts } from '../background/backgroundAlerts';
import { useAuth } from '../context/AuthContext';
import { ConversationsProvider } from '../context/ConversationsContext';
import { MenuProvider } from '../context/MenuContext';
import { TabProvider } from '../context/TabContext';
import { UpdateProvider } from '../context/UpdateContext';
import LoginScreen from '../screens/login/LoginScreen';
import { useColors } from '../theme/useColors';
import { navigationRef, type RootStackParams } from './routes';
import MainTabs from './MainTabs';
import SideMenu from './SideMenu';

const Stack = createNativeStackNavigator<RootStackParams>();

const RootNavigator = () => {
  const { status } = useAuth();
  const colors = useColors();
  const scheme = useColorScheme();

  useEffect(() => {
    if (status === 'signedIn') startBackgroundAlerts().catch(() => undefined);
  }, [status]);

  if (status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (status === 'signedOut') return <LoginScreen />;

  const base: Theme = scheme === 'light' ? DefaultTheme : DarkTheme;
  const theme: Theme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };

  return (
    <UpdateProvider>
      <ConversationsProvider>
        <MenuProvider>
          <TabProvider>
            <NavigationContainer ref={navigationRef} theme={theme}>
              <Stack.Navigator screenOptions={{ headerShown: false }}>
                <Stack.Screen name='Main' component={MainTabs} />
              </Stack.Navigator>
            </NavigationContainer>
            <SideMenu />
          </TabProvider>
        </MenuProvider>
      </ConversationsProvider>
    </UpdateProvider>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

export default RootNavigator;
