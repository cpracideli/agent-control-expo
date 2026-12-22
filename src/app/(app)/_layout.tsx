import { Stack } from 'expo-router';
import { useTheme } from '@/constants/theme';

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
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="m/[screen]" />
    </Stack>
  );
}
