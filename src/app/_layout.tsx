import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AuthProvider, useAuth } from '@/lib/auth';
import { theme } from '@/constants/theme';

function Gate() {
  const { ready, authed } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    const seg0 = segments[0] as string | undefined;
    const inLogin = seg0 === 'login';
    const inAuthCallback = seg0 === 'auth';
    if (!authed && !inLogin && !inAuthCallback) router.replace('/login');
    else if (authed && (inLogin || inAuthCallback)) router.replace('/chat');
  }, [ready, authed, segments]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center' }}><ActivityIndicator color={theme.accent} /></View>;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="(app)" />
    </Stack>
  );
}

export default function Root() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Gate />
    </AuthProvider>
  );
}
