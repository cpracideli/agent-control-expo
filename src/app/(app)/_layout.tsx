import { Stack } from 'expo-router';
import { View } from 'react-native';
import { VoiceCallHost } from '@/components/voice/VoiceCall';
import { useTheme } from '@/constants/theme';

export default function AppLayout() {
  const t = useTheme();

  return (
    <View style={{ flex: 1 }}>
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
      <VoiceCallHost />
    </View>
  );
}
