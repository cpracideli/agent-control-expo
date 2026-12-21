import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { Button, Card, Muted, Screen, T } from '@/components/ui';
import { SCREENS } from '@/lib/screens';
import { useAuth } from '@/lib/auth';
import { theme } from '@/constants/theme';

export default function MoreScreen() {
  const { logout, baseUrl } = useAuth();
  const groups = [...new Set(SCREENS.map((s) => s.group))];
  return (
    <Screen>
      {groups.map((g) => (
        <Card key={g}>
          <Muted>{g}</Muted>
          {SCREENS.filter((s) => s.group === g).map((s) => (
            <Pressable key={s.id} onPress={() => router.push(('/' + s.id) as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <Ionicons name={s.icon as any} size={22} color={theme.accent} />
              <T style={{ flex: 1 }}>{s.title}</T>
              <Ionicons name="chevron-forward" size={18} color={theme.muted} />
            </Pressable>
          ))}
        </Card>
      ))}
      <Muted>{baseUrl}</Muted>
      <Button label="Sair" variant="ghost" onPress={logout} />
    </Screen>
  );
}
