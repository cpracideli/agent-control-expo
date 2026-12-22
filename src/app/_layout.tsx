import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider, useAuth } from '@/lib/auth';
import { DockProvider, useDock } from '@/lib/dock';
import { ThemeProvider, useTheme } from '@/constants/theme';
import { ThemeFade } from '@/components/motion';
import { ScreenErrorBoundary } from '@/components/ErrorBoundary';

function Gate() {
  const { ready: authReady, authed } = useAuth();
  const { ready: dockReady, dock } = useDock();
  const t = useTheme();
  const segments = useSegments();
  const router = useRouter();

  const ready = authReady && dockReady;
  const firstTab = dock[0] || 'chat';

  useEffect(() => {
    if (!ready) return;
    const seg0 = segments[0] as string | undefined;
    const inLogin = seg0 === 'login';
    const inAuthCallback = seg0 === 'auth';
    if (!authed && !inLogin && !inAuthCallback) router.replace('/login');
    else if (authed && (inLogin || inAuthCallback)) {
      router.replace(`/(app)/(tabs)/${firstTab}` as any);
    }
  }, [ready, authed, firstTab, segments, router]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: t.bg,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator color={t.accent} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="(app)" />
    </Stack>
  );
}

function ThemedRoot() {
  const { isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScreenErrorBoundary>
        <Gate />
      </ScreenErrorBoundary>
      <ThemeFade />
    </>
  );
}

export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AuthProvider>
          <DockProvider>
            <ThemedRoot />
          </DockProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
