// Centro de Comando: sub-abas "Hoje" (tela HojeScreen reutilizada) e "Fluxo ao Vivo" (traces).
// Porte de pages/Command.jsx. Params da rota: tab ('hoje' | 'flow'), botId, chat, scope, trace/id
// (também aceita o formato gerado por hashToRoute para #/command/flow/ID e #/traces).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic, type IoniconsName } from '@/components/glass';
import { ToastHost } from '@/components/ops/kit';
import { useLoad } from '@/lib/ops/util';
import { tracesApi } from '@/lib/command/api';
import { TraceRoute, parseCommandParams, routeKey, routeToParams } from '@/lib/command/route';
import TraceFlow from '@/components/command/TraceFlow';
import HojeScreen from '@/screens/Hoje';

export default function CommandScreen() {
  const t = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const parsed = parseCommandParams(params as any);
  const [route, setRoute] = useState<TraceRoute>({ tab: parsed.tab, chatId: parsed.chatId, scope: parsed.scope, traceId: parsed.traceId });
  const [focusBotId, setFocusBotId] = useState(parsed.botId);
  const [flowRunning, setFlowRunning] = useState<number | null>(null);
  const lastKey = useRef(routeKey(route) + '|' + parsed.botId);

  // Navegação externa (outra tela fez push/setParams em /command)
  const incomingKey = routeKey(parsed) + '|' + parsed.botId;
  useEffect(() => {
    if (incomingKey === lastKey.current) return;
    lastKey.current = incomingKey;
    setRoute({ tab: parsed.tab, chatId: parsed.chatId, scope: parsed.scope, traceId: parsed.traceId });
    setFocusBotId(parsed.botId);
  }, [incomingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyRoute = useCallback((next: TraceRoute, botId: string) => {
    lastKey.current = routeKey(next) + '|' + botId;
    setRoute(next);
    setFocusBotId(botId);
    router.setParams(routeToParams(next, botId) as any);
  }, [router]);

  const openTab = (tab: 'hoje' | 'flow') => {
    haptic.selection();
    if (tab === route.tab) return;
    applyRoute({ tab, chatId: '', scope: 'run', traceId: '' }, '');
  };

  const onRouteChange = useCallback((next: Omit<TraceRoute, 'tab'>) => {
    const chatId = next.chatId ?? '';
    const traceId = next.traceId ?? '';
    const scope = next.scope || (chatId ? (traceId ? 'run' : 'chat') : 'run');
    applyRoute({ tab: 'flow', chatId, scope, traceId }, chatId ? '' : focusBotId);
  }, [applyRoute, focusBotId]);

  const bots = useLoad(() => tracesApi.bots(), [], 60000);
  // Contagem ao vivo para o selo da aba enquanto "Hoje" está aberta (no Fluxo vem do próprio stream).
  const ov = useLoad(route.tab === 'hoje' ? () => tracesApi.overview() : null, [route.tab], route.tab === 'hoje' ? 8000 : 0);
  const liveCount = route.tab === 'flow' && flowRunning !== null ? flowRunning : (ov.data?.running || []).length;

  const subTabs = (
    <View style={[s.tabs, { backgroundColor: t.sunken }]} accessibilityRole="tablist">
      <TabBtn sf="square.grid.2x2" fallback="grid-outline" label="Hoje" on={route.tab === 'hoje'} onPress={() => openTab('hoje')} />
      <TabBtn
        sf="point.3.connected.trianglepath.dotted"
        fallback="git-network-outline"
        label="Fluxo ao Vivo"
        on={route.tab === 'flow'}
        onPress={() => openTab('flow')}
        badge={liveCount > 0 ? liveCount : 0}
      />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {subTabs}
      {route.tab === 'flow' ? (
        <ToastHost>
          <TraceFlow
            bots={Array.isArray(bots.data) ? bots.data : []}
            chatId={route.chatId}
            scope={route.scope}
            initialTraceId={route.traceId}
            focusBotId={focusBotId}
            onRouteChange={onRouteChange}
            onRunningCountChange={setFlowRunning}
          />
        </ToastHost>
      ) : (
        <HojeScreen onOpenFlow={(botId) => { haptic.selection(); applyRoute({ tab: 'flow', chatId: '', scope: 'run', traceId: '' }, botId || ''); }} />
      )}
    </View>
  );
}

function TabBtn({
  sf,
  fallback,
  label,
  on,
  onPress,
  badge = 0,
}: {
  sf: SFSymbol;
  fallback: IoniconsName;
  label: string;
  on: boolean;
  onPress: () => void;
  badge?: number;
}) {
  const t = useTheme();
  const activeBg = t.isDark ? '#636366' : t.card;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[s.tab, on && [s.tabOn, { backgroundColor: activeBg }]]}
    >
      <NativeIcon sf={sf} fallback={fallback} size={14} color={on ? t.text : t.muted} weight={on ? 'semibold' : 'regular'} />
      <Text style={[s.tabText, { color: on ? t.text : t.muted, fontWeight: on ? '600' : '500' }]} numberOfLines={1}>
        {label}
      </Text>
      {badge > 0 ? (
        <View style={[s.live, { backgroundColor: t.ok + '22' }]} accessibilityLabel={`${badge} em execução`}>
          <View style={[s.liveDot, { backgroundColor: t.ok }]} />
          <Text style={{ color: t.ok, fontSize: 11, fontWeight: '700' }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 2, marginHorizontal: 14, marginTop: 10, marginBottom: 4, padding: 3, borderRadius: 12 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 9 },
  tabOn: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 2,
  },
  tabText: { fontSize: 13.5, letterSpacing: -0.1 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
});
