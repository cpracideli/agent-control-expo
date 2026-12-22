import { Stack } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { SCREENS } from '@/lib/screens';

export default function AppLayout() {
  const t = useTheme();

  return (
    <Stack
      screenOptions={{
        headerLargeTitle: false,
        headerTransparent: false,
        headerShadowVisible: false,
        headerTintColor: t.accent,
        headerStyle: { backgroundColor: t.bg },
        headerTitleStyle: { color: t.text },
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
