import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

// Rota de retorno do OAuth (agentcontrol://auth ou /auth na web).
// Completa a sessão aberta por WebBrowser.openAuthSessionAsync sem cair em 404.
export default function AuthCallback() {
  const t = useTheme();
  const router = useRouter();
  const { ready, authed } = useAuth();

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  useEffect(() => {
    if (!ready || authed) return undefined;
    const hasOpener =
      Platform.OS === 'web' && typeof window !== 'undefined' && Boolean(window.opener);
    if (hasOpener) return undefined;
    const timer = setTimeout(() => {
      router.replace('/login');
    }, 2500);
    return () => clearTimeout(timer);
  }, [ready, authed, router]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={t.accent} />
    </View>
  );
}
