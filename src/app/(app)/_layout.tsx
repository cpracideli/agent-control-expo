import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { SCREENS } from '@/lib/screens';

export default function AppLayout() {
  const t = useTheme();
  const isIOS = Platform.OS === 'ios';

  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerTransparent: isIOS,
        headerShadowVisible: false,
        headerTintColor: t.accent,
        headerStyle: isIOS ? undefined : { backgroundColor: t.card },
        headerTitleStyle: { color: t.text },
        headerLargeTitleStyle: { color: t.text },
        contentStyle: { backgroundColor: t.bg },
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      {SCREENS.map((s) => (
        <Stack.Screen key={s.id} name={s.id} options={{ title: s.title }} />
      ))}
    </Stack>
  );
}
