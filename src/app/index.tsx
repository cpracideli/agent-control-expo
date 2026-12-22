import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useDock } from '@/lib/dock';

export default function Index() {
  const { ready: authReady, authed } = useAuth();
  const { ready: dockReady, dock } = useDock();
  const t = useTheme();

  if (!authReady || !dockReady) {
    return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  }
  if (!authed) {
    return <Redirect href="/login" />;
  }
  const firstTab = dock[0] || 'chat';
  return <Redirect href={`/(app)/(tabs)/${firstTab}` as any} />;
}
