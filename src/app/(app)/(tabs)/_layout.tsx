import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { get } from '@/lib/api';
import { NativeIcon, haptic } from '@/components/glass';

type RunningItem = {
  chatId?: string;
  bot?: string;
  botName?: string;
  prompt?: string;
};

type TabLiveStatus = {
  boardCount: number;
  running: RunningItem[];
};

const POLL_MS = 15000;

function countActiveTickets(list: unknown): number {
  if (!Array.isArray(list)) return 0;
  let inProgress = 0;
  let open = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const st = String((item as any).status || '').toLowerCase();
    if (st === 'done' || st === 'archived' || st === 'cancelled' || st === 'canceled') continue;
    open += 1;
    if (st === 'in_progress' || st === 'doing' || st === 'running' || (item as any).running) {
      inProgress += 1;
    }
  }
  return inProgress > 0 ? inProgress : open;
}

function useTabLiveStatus(enabled: boolean): TabLiveStatus {
  const [status, setStatus] = useState<TabLiveStatus>({ boardCount: 0, running: [] });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;

    const poll = async () => {
      const [ovRes, tkRes] = await Promise.allSettled([
        get<any>('/bridge/overview'),
        get<any[]>('/bridge/tickets'),
      ]);
      if (!alive) return;

      const ov = ovRes.status === 'fulfilled' ? ovRes.value : null;
      const tickets = tkRes.status === 'fulfilled' ? tkRes.value : ov?.tickets;
      const running: RunningItem[] = Array.isArray(ov?.running) ? ov.running : [];
      const boardCount = countActiveTickets(tickets);

      setStatus((prev) => {
        if (prev.boardCount === boardCount && prev.running.length === running.length) {
          const sameFirst =
            prev.running[0]?.chatId === running[0]?.chatId &&
            prev.running[0]?.prompt === running[0]?.prompt;
          if (sameFirst) return prev;
        }
        return { boardCount, running };
      });
    };

    void poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [enabled]);

  return status;
}

function RunningBottomAccessory({ running }: { running: RunningItem[] }) {
  const t = useTheme();
  const router = useRouter();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const current = running[0];
  if (!current) return null;

  const isInline = placement === 'inline';
  const count = running.length;
  const label =
    current.botName ||
    current.bot ||
    (count > 1 ? `${count} execuções ativas` : 'Agente em execução');
  const detail = current.prompt ? String(current.prompt).trim() : 'Toque para acompanhar';

  const handleOpen = () => {
    haptic.light();
    if (current.chatId && current.chatId.startsWith('web:')) {
      router.push({ pathname: '/chat', params: { chat: current.chatId.slice(4) } } as any);
    } else {
      router.push('/hoje' as any);
    }
  };

  return (
    <Pressable
      onPress={handleOpen}
      style={({ pressed }) => [
        s.accessory,
        isInline && s.accessoryInline,
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <ActivityIndicator size="small" color={t.accent} />
      <View style={s.accessoryText}>
        <Text style={[s.accessoryTitle, { color: t.text }]} numberOfLines={1}>
          {label}
          {count > 1 && !isInline ? ` (+${count - 1})` : ''}
        </Text>
        {!isInline ? (
          <Text style={[s.accessorySub, { color: t.muted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {!isInline ? (
        <View style={[s.accessoryArrow, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="chevron.right" fallback="chevron-forward" size={13} color={t.text} weight="semibold" />
        </View>
      ) : null}
    </Pressable>
  );
}

function WebTabsLayout({ boardCount }: { boardCount: number }) {
  const t = useTheme();
  const webGlass = {
    backdropFilter: 'blur(24px) saturate(185%)',
    WebkitBackdropFilter: 'blur(24px) saturate(185%)',
  } as any;

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: t.panel,
          borderBottomColor: t.sep,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
        headerTintColor: t.text,
        headerShadowVisible: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarBadgeStyle: {
          backgroundColor: t.danger,
          color: '#ffffff',
          fontSize: 11,
          fontWeight: '700',
        },
        tabBarStyle: [
          {
            backgroundColor: t.glassBg,
            borderTopColor: t.glassBorder,
            borderTopWidth: StyleSheet.hairlineWidth,
            height: 62,
            paddingBottom: 6,
            paddingTop: 6,
          },
          webGlass,
        ],
      }}
    >
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Chat',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} size={size} color={(color ?? t.muted) as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="hoje"
        options={{
          title: 'Hoje',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'sunny' : 'sunny-outline'} size={size} color={(color ?? t.muted) as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="board"
        options={{
          title: 'Board',
          tabBarBadge: boardCount > 0 ? (boardCount > 99 ? '99+' : boardCount) : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'albums' : 'albums-outline'} size={size} color={(color ?? t.muted) as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'Mais',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'grid' : 'grid-outline'} size={size} color={(color ?? t.muted) as string} />
          ),
        }}
      />
    </Tabs>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const { authed } = useAuth();
  const { boardCount, running } = useTabLiveStatus(authed);

  if (Platform.OS === 'web') {
    return <WebTabsLayout boardCount={boardCount} />;
  }

  const badgeText = boardCount > 0 ? (boardCount > 99 ? '99+' : String(boardCount)) : undefined;

  return (
    <NativeTabs
      minimizeBehavior={Platform.OS === 'ios' ? 'onScrollDown' : undefined}
      tintColor={t.accent}
      backgroundColor={Platform.OS === 'android' ? t.card : undefined}
      iconColor={{ default: t.muted, selected: t.accent }}
      labelStyle={{
        default: { color: t.muted },
        selected: { color: t.accent },
      }}
      badgeBackgroundColor={t.danger}
    >
      <NativeTabs.Trigger name="chat">
        <NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="bubble.left.and.bubble.right.fill"
          src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="chatbubbles" />}
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="hoje">
        <NativeTabs.Trigger.Label>Hoje</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="sun.max.fill"
          src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="sunny" />}
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="board">
        <NativeTabs.Trigger.Label>Board</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="rectangle.stack.fill"
          src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="albums" />}
        />
        <NativeTabs.Trigger.Badge hidden={!badgeText}>{badgeText}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>Mais</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="square.grid.2x2.fill"
          src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="grid" />}
        />
      </NativeTabs.Trigger>

      {Platform.OS === 'ios' && running.length > 0 ? (
        <NativeTabs.BottomAccessory>
          <RunningBottomAccessory running={running} />
        </NativeTabs.BottomAccessory>
      ) : null}
    </NativeTabs>
  );
}

const s = StyleSheet.create({
  accessory: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 10,
  },
  accessoryInline: {
    paddingHorizontal: 10,
    gap: 8,
  },
  accessoryText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  accessoryTitle: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  accessorySub: {
    fontSize: 11.5,
  },
  accessoryArrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
