import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { theme } from '@/constants/theme';

const tab = (title: string, icon: any) => ({
  title,
  tabBarIcon: ({ color, size }: any) => <Ionicons name={icon} size={size} color={color} />,
});

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: theme.card }, headerTintColor: theme.text,
      tabBarStyle: { backgroundColor: theme.card, borderTopColor: theme.border },
      tabBarActiveTintColor: theme.accent, tabBarInactiveTintColor: theme.muted,
    }}>
      <Tabs.Screen name="chat" options={tab('Chat', 'chatbubbles-outline')} />
      <Tabs.Screen name="hoje" options={tab('Hoje', 'sunny-outline')} />
      <Tabs.Screen name="board" options={tab('Board', 'albums-outline')} />
      <Tabs.Screen name="more" options={tab('Mais', 'grid-outline')} />
    </Tabs>
  );
}
