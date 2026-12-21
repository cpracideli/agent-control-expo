import { Stack } from 'expo-router';
import { theme } from '@/constants/theme';
import { SCREENS } from '@/lib/screens';

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: theme.card }, headerTintColor: theme.text, contentStyle: { backgroundColor: theme.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      {SCREENS.map((s) => <Stack.Screen key={s.id} name={s.id} options={{ title: s.title }} />)}
    </Stack>
  );
}
