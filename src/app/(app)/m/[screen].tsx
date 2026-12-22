// Rota dinâmica única de Stack para abrir qualquer uma das 22 telas sem colidir com /(app)/(tabs)/<id>.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { Button } from '@/components/ui';
import { ScreenErrorBoundary } from '@/components/ErrorBoundary';
import { SCREEN_TITLES } from '@/lib/ops/nav';

import ArtifactsScreen from '@/screens/Artifacts';
import BoardScreen from '@/screens/Board';
import BotsScreen from '@/screens/Bots';
import CallsScreen from '@/screens/Calls';
import ChatScreen from '@/screens/Chat';
import CommandScreen from '@/screens/Command';
import ComputerScreen from '@/screens/Computer';
import DashboardsScreen from '@/screens/Dashboards';
import EnvsScreen from '@/screens/Envs';
import HojeScreen from '@/screens/Hoje';
import InboxScreen from '@/screens/Inbox';
import LogsScreen from '@/screens/Logs';
import McpScreen from '@/screens/Mcp';
import MemoryScreen from '@/screens/Memory';
import OverviewScreen from '@/screens/Overview';
import ProjectsScreen from '@/screens/Projects';
import ProvidersScreen from '@/screens/Providers';
import SchedulesScreen from '@/screens/Schedules';
import SkillsScreen from '@/screens/Skills';
import StatusScreen from '@/screens/Status';
import UsageScreen from '@/screens/Usage';
import WorkflowsScreen from '@/screens/Workflows';

const SCREEN_COMPONENTS: Record<string, React.ComponentType> = {
  chat: ChatScreen,
  hoje: HojeScreen,
  board: BoardScreen,
  overview: OverviewScreen,
  command: CommandScreen,
  inbox: InboxScreen,
  bots: BotsScreen,
  schedules: SchedulesScreen,
  calls: CallsScreen,
  projects: ProjectsScreen,
  workflows: WorkflowsScreen,
  computer: ComputerScreen,
  dashboards: DashboardsScreen,
  artifacts: ArtifactsScreen,
  memory: MemoryScreen,
  skills: SkillsScreen,
  providers: ProvidersScreen,
  usage: UsageScreen,
  mcp: McpScreen,
  envs: EnvsScreen,
  logs: LogsScreen,
  status: StatusScreen,
};

export default function ModuleScreenRoute() {
  const { screen } = useLocalSearchParams<{ screen?: string | string[] }>();
  const t = useTheme();
  const router = useRouter();

  const id = Array.isArray(screen) ? screen[0] : screen;
  const ScreenComponent = id ? SCREEN_COMPONENTS[id] : undefined;
  const title = (id && SCREEN_TITLES[id]) || 'Módulo';

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/(tabs)/more' as any);
  };

  if (!ScreenComponent) {
    return (
      <>
        <Stack.Screen options={{ title: 'Módulo', headerShown: true }} />
        <View style={[s.fallback, { backgroundColor: t.bg }]}>
          <Text style={[s.title, { color: t.text }]}>Tela não encontrada</Text>
          <Text style={[s.sub, { color: t.muted }]}>
            O módulo solicitado ({id || 'indefinido'}) não está disponível.
          </Text>
          <Button label="Voltar" variant="primary" onPress={handleBack} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title, headerShown: id !== 'chat' }} />
      <ScreenErrorBoundary key={id} name={title} onBack={handleBack}>
        <ScreenComponent />
      </ScreenErrorBoundary>
    </>
  );
}

const s = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
  },
  sub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 4,
  },
});
