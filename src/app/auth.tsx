import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { theme } from '@/constants/theme';

// Rota de retorno do OAuth (agentcontrol://auth ou /auth na web).
// Completa a sessão aberta por WebBrowser.openAuthSessionAsync sem cair em 404.
export default function AuthCallback() {
  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={theme.accent} />
    </View>
  );
}
