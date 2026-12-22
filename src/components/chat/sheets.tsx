// Folhas e modais do Chat: lista de conversas, modelo/provedor/esforço, menu "mais", ações, limites, tarefas, captura, desfazer.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { PressableScale, PulseDot } from '@/components/motion';
import { EASE_OUT, SPRING_UI, clampRubber, enterStagger, project } from '@/lib/motion';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Input, SegmentedControl } from '@/components/ui';
import { chatApi, type Bot, type Chat, type Message } from '@/lib/chat/bridge';
import {
  channelLabel,
  chatActivity,
  isLiveSession,
  linkedChannels,
  matchesChannel,
} from '@/lib/chat/chatChannel';
import { formatResetInfo, getProviderLimitStatus, getProviderPickerLimit } from '@/lib/chat/providerLimits';
import { provName } from '@/lib/chat/prov';
import { ProvIcon } from '@/components/ProvIcon';
import { Badge, Chip, IconBtn, Label, MenuGroup, MenuRow, Sheet, SmallBtn, confirmAsk, useToast } from './kit';
import { BotAvatar } from './parts';
import { CAPTURE_KINDS, type MenuItem } from './MessageItem';

// ---------- drawer de Conversas ----------
// Fica ATRÁS da tela do chat (Chat.tsx empurra o chat para a direita com `x`). Aqui só desenhamos o conteúdo.
const SERIF = Platform.select({ ios: 'ui-serif', android: 'serif', default: 'ui-serif, Georgia, serif' }) as string;

type DrawerItem =
  | { k: 'head'; key: string; label: string; collapsed: boolean; toggle: boolean }
  | { k: 'row'; key: string; chat: Chat; pinned: boolean };

function dayGroup(iso?: string) {
  if (!iso) return 'Anteriores';
  const d = new Date(iso);
  const now = new Date();
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ts = d.getTime();
  if (!Number.isFinite(ts)) return 'Anteriores';
  if (ts >= sod) return 'Hoje';
  if (ts >= sod - 86400000) return 'Ontem';
  if (ts >= sod - 6 * 86400000) return 'Esta semana';
  return 'Anteriores';
}

type ViewRef = React.ComponentRef<typeof View>;

// Popover que cresce a partir da origem (botão), 170ms easeOut; some com fade curto.
function popEnter() {
  'worklet';
  const cfg = { duration: 170, easing: EASE_OUT };
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.92 }] },
    animations: { opacity: withTiming(1, cfg), transform: [{ scale: withTiming(1, cfg) }] },
  };
}

function PopoverCard({ style, children }: { style: any; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <Animated.View
      entering={reduce ? undefined : Platform.OS === 'web' ? FadeIn.duration(150) : popEnter}
      exiting={reduce ? undefined : FadeOut.duration(110)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

export function ChatListSheet({
  visible,
  x,
  openSV,
  width: W,
  bottomOffset,
  onClose,
  chats,
  current,
  bots,
  projects,
  loading,
  onRefresh,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onTogglePin,
  onToggleArchive,
  onMove,
  onClearAll,
  onSettings,
  onProjects,
}: {
  visible: boolean;
  x: SharedValue<number>;
  openSV: SharedValue<boolean>;
  width: number;
  bottomOffset: number;
  onClose: () => void;
  chats: Chat[];
  current: string | null;
  bots: Record<string, Bot>;
  projects: any[];
  loading: boolean;
  onRefresh: () => void;
  onSelect: (id: string) => void;
  onNew: (projectId?: string) => void;
  onRename: (c: Chat) => void;
  onDelete: (c: Chat) => void;
  onTogglePin: (c: Chat) => void;
  onToggleArchive: (c: Chat) => void;
  onMove: (c: Chat) => void;
  onClearAll: () => void;
  onSettings: () => void;
  onProjects: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [chan, setChan] = useState('all');
  const [proj, setProj] = useState('');
  const [menuFor, setMenuFor] = useState<Chat | null>(null);
  const [panel, setPanel] = useState<null | 'filter' | 'more'>(null);
  const [anchor, setAnchor] = useState<{ top?: number; bottom?: number; right: number; up: boolean } | null>(null);
  const rootRef = useRef<ViewRef>(null);
  const filterBtnRef = useRef<ViewRef>(null);
  const moreBtnRef = useRef<ViewRef>(null);
  // Abre o popover ancorado logo abaixo do botão que o disparou (coordenadas relativas ao drawer).
  const openPanel = (which: 'filter' | 'more', ref: React.RefObject<ViewRef | null>) => {
    const btn = ref.current;
    const root = rootRef.current;
    if (!btn || !root || typeof (btn as any).measureInWindow !== 'function') {
      setAnchor(null);
      setPanel(which);
      return;
    }
    root.measureInWindow((rx, ry, rw, rh) => {
      btn.measureInWindow((bx, by, bw, bh) => {
        const right = Math.max(8, rx + rw - (bx + bw) - 4);
        const below = by - ry + bh + 6;
        // Sem espaço abaixo (rodapé de vidro), abre para cima a partir do botão.
        if (below + 300 > rh - 90) setAnchor({ bottom: ry + rh - by + 6, right, up: true });
        else setAnchor({ top: below, right, up: false });
        setPanel(which);
      });
    });
  };
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [kb, setKb] = useState(0);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      if (menuFor) setMenuFor(null);
      if (panel) setPanel(null);
    }
  }
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const channels = useMemo(() => linkedChannels(chats), [chats]);
  const projList = useMemo(() => (projects || []).filter((p) => p && !p.archived), [projects]);
  const archivedCount = chats.filter((c) => c.archived).length;

  const items = useMemo<DrawerItem[]>(() => {
    const query = q.trim().toLowerCase();
    const list = chats
      .filter((c) => (archived ? Boolean(c.archived) : !c.archived))
      .filter((c) => matchesChannel(c, channels.length ? chan : 'all'))
      .filter((c) => !proj || (c.projectId || '') === proj)
      .filter((c) => !query || (c.title || '').toLowerCase().includes(query))
      .sort((a, b) => String(chatActivity(b)).localeCompare(String(chatActivity(a))));
    const out: DrawerItem[] = [];
    const pinned = archived ? [] : list.filter((c) => c.pinned);
    const rest = archived ? list : list.filter((c) => !c.pinned);
    if (pinned.length) {
      out.push({ k: 'head', key: 'h-pin', label: 'Fixados', collapsed: !!collapsed.pin, toggle: true });
      if (!collapsed.pin) pinned.forEach((c) => out.push({ k: 'row', key: c.id, chat: c, pinned: true }));
    }
    if (rest.length) {
      out.push({ k: 'head', key: 'h-rec', label: archived ? 'Arquivadas' : 'Recentes', collapsed: !!collapsed.rec, toggle: true });
      if (!collapsed.rec) {
        let last = '';
        rest.forEach((c) => {
          const g = archived ? '' : dayGroup(chatActivity(c));
          if (g && g !== last) {
            out.push({ k: 'head', key: 'g-' + g, label: g, collapsed: false, toggle: false });
            last = g;
          }
          out.push({ k: 'row', key: c.id, chat: c, pinned: false });
        });
      }
    }
    return out;
  }, [chats, q, archived, chan, proj, channels.length, collapsed]);

  const filterTag = [
    chan !== 'all' ? (chan === 'web' ? 'Web' : channelLabel(chan)) : '',
    proj ? projList.find((p) => p.id === proj)?.name || 'Projeto' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const panelBg = t.isDark ? '#242427' : '#ffffff';
  const activeBg = t.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const hairline = t.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

  const drawerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [0, W * 0.5, W], [0.4, 0.85, 1], 'clamp'),
    transform: [{ translateX: interpolate(x.get(), [0, W], [-W * 0.12, 0], 'clamp') }],
  }));

  // Fechar arrastando o próprio drawer para a esquerda (1:1 com o dedo).
  const startX = useSharedValue(0);
  const reduce = useReducedMotion();
  const closePan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onBegin(() => {
          cancelAnimation(x);
          startX.set(x.get());
        })
        .onUpdate((e) => {
          x.set(clampRubber(startX.get() + e.translationX, 0, W, 90));
        })
        .onEnd((e) => {
          const open = x.get() + project(e.velocityX) > W / 2;
          openSV.set(open);
          x.set(
            reduce
              ? withTiming(open ? W : 0, { duration: 160 })
              : withSpring(open ? W : 0, { ...SPRING_UI, overshootClamping: true, velocity: e.velocityX }),
          );
          if (!open) scheduleOnRN(onClose);
        })
        .onFinalize((_e, ok) => {
          if (!ok && x.get() !== (openSV.get() ? W : 0)) x.set(withSpring(openSV.get() ? W : 0, SPRING_UI));
        }),
    [W, onClose, x, startX, openSV, reduce],
  );

  const footerBottom = kb > 0 ? kb + 8 : Math.max(bottomOffset - 8, insets.bottom) + 8;
  const contentW = W - 8;

  const renderItem = ({ item, index }: { item: DrawerItem; index: number }) => {
    if (item.k === 'head') {
      const isGroup = !item.toggle;
      const isRecent = item.key === 'h-rec';
      return (
        <Pressable
          disabled={!item.toggle}
          onPress={() => {
            glassHaptic.selection();
            setCollapsed((m) => ({ ...m, [item.key === 'h-pin' ? 'pin' : 'rec']: !m[item.key === 'h-pin' ? 'pin' : 'rec'] }));
          }}
          style={[s.dHead, isGroup && { paddingTop: 12, paddingBottom: 2 }]}
          accessibilityRole={item.toggle ? 'button' : undefined}
          accessibilityLabel={item.toggle ? `${item.label}, ${item.collapsed ? 'recolhido' : 'expandido'}` : undefined}
        >
          <Text style={[s.dHeadTxt, { color: t.muted }, isGroup && { fontSize: 12.5, opacity: 0.75 }]}>{item.label}</Text>
          {isRecent && filterTag ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                setChan('all');
                setProj('');
              }}
              style={[s.tag, { backgroundColor: activeBg }]}
              accessibilityLabel="Limpar filtro"
            >
              <Text style={{ color: t.text, fontSize: 11.5, fontWeight: '500' }} numberOfLines={1}>
                {filterTag}
              </Text>
              <NativeIcon sf="xmark" fallback="close" size={9} color={t.muted} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          {isRecent ? (
            <Pressable
              ref={filterBtnRef}
              hitSlop={10}
              onPress={() => {
                glassHaptic.selection();
                openPanel('filter', filterBtnRef);
              }}
              accessibilityLabel="Filtrar conversas"
              style={{ marginRight: item.toggle ? 14 : 0 }}
            >
              <NativeIcon sf="line.3.horizontal.decrease" fallback="filter-outline" size={17} color={filterTag ? t.text : t.muted} />
            </Pressable>
          ) : null}
          {item.toggle ? (
            <NativeIcon sf={item.collapsed ? 'chevron.down' : 'chevron.up'} fallback={item.collapsed ? 'chevron-down' : 'chevron-up'} size={13} color={t.muted} weight="semibold" />
          ) : null}
        </Pressable>
      );
    }
    const c = item.chat;
    const active = c.id === current;
    const live = isLiveSession(c);
    const dot = c.pendingPrompt ? t.danger : c.running ? '#ff9f0a' : live ? '#30d158' : c.unread && !active ? t.warn : null;
    return (
      <Animated.View entering={enterStagger(index, reduce)}>
      <PressableScale
        scaleTo={0.98}
        onPress={() => {
          glassHaptic.selection();
          onSelect(c.id);
        }}
        onLongPress={() => {
          glassHaptic.medium();
          setMenuFor(c);
        }}
        delayLongPress={320}
        accessibilityHint="Segure para renomear, fixar, mover, arquivar ou apagar"
        style={({ pressed }) => [
          s.dRow,
          { backgroundColor: active ? activeBg : pressed ? (t.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)') : 'transparent' },
        ]}
      >
        {item.pinned ? (
          <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={20} color={t.muted} />
        ) : null}
        <Text style={[s.dTitle, { color: t.text }]} numberOfLines={1}>
          {c.title || 'Nova conversa'}
        </Text>
        {dot ? (
          <View accessibilityLabel={c.running ? 'rodando' : live ? 'ao vivo' : 'novo'}>
            <PulseDot color={dot} size={7} active={Boolean(c.running || (live && !c.pendingPrompt))} />
          </View>
        ) : null}
        <View style={{ opacity: 0.55 }}>
          <ProvIcon id={c.provider} size={14} />
        </View>
      </PressableScale>
      </Animated.View>
    );
  };

  const filterRows: { key: string; label: string; on: boolean; onPress: () => void; icon: string }[] = [
    { key: 'all', label: 'Todas', on: chan === 'all' && !proj, icon: 'albums-outline', onPress: () => { setChan('all'); setProj(''); } },
    ...(channels.length
      ? (['web', ...channels] as string[]).map((c) => ({
          key: 'c-' + c,
          label: c === 'web' ? 'Web' : channelLabel(c),
          on: chan === c,
          icon: c === 'web' ? 'globe-outline' : 'chatbubbles-outline',
          onPress: () => setChan(chan === c ? 'all' : c),
        }))
      : []),
    ...projList.map((p) => ({
      key: 'p-' + p.id,
      label: p.name as string,
      on: proj === p.id,
      icon: 'folder-outline',
      onPress: () => setProj(proj === p.id ? '' : p.id),
    })),
  ];

  const popRow = (label: string, icon: string, onPress: () => void, on = false, danger = false) => (
    <Pressable
      key={label}
      onPress={() => {
        glassHaptic.selection();
        onPress();
      }}
      style={({ pressed }) => [s.popRow, pressed && { backgroundColor: activeBg }]}
    >
      <Ionicons name={icon as any} size={18} color={danger ? t.danger : t.text} />
      <Text style={{ flex: 1, fontSize: 16, color: danger ? t.danger : t.text }} numberOfLines={1}>
        {label}
      </Text>
      {on ? <Ionicons name="checkmark" size={18} color={t.accent} /> : null}
    </Pressable>
  );

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: t.isDark ? '#1a1a1c' : '#f2f2f5' }, drawerStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <GestureDetector gesture={Gesture.Simultaneous(closePan, Gesture.Native())}>
        <View ref={rootRef} collapsable={false} style={{ flex: 1, width: contentW, paddingTop: insets.top + 8 }}>
          <View style={s.dTop}>
            <Text style={[s.dBig, { color: t.text, fontFamily: SERIF }]} numberOfLines={1} adjustsFontSizeToFit>
              Conversas
            </Text>
            <PressableScale
              ref={moreBtnRef}
              scaleTo={0.94}
              onPress={() => {
                glassHaptic.light();
                openPanel('more', moreBtnRef);
              }}
              accessibilityLabel="Mais opções"
            >
              <GlassSurface isInteractive style={s.circle}>
                <NativeIcon sf="ellipsis" fallback="ellipsis-horizontal" size={18} color={t.text} />
              </GlassSurface>
            </PressableScale>
          </View>

          <View style={{ paddingHorizontal: 10, paddingTop: 6 }}>
            <PressableScale
              scaleTo={0.98}
              onPress={() => {
                glassHaptic.light();
                onNew(proj);
              }}
              style={({ pressed }) => [s.dRow, { gap: 14 }, pressed && { backgroundColor: activeBg }]}
            >
              <NativeIcon sf="square.and.pencil" fallback="create-outline" size={20} color={t.text} />
              <Text style={[s.dTitle, { color: t.text }]}>Nova conversa</Text>
            </PressableScale>
            <PressableScale
              scaleTo={0.98}
              onPress={() => {
                glassHaptic.light();
                onProjects();
              }}
              style={({ pressed }) => [s.dRow, { gap: 14 }, pressed && { backgroundColor: activeBg }]}
            >
              <NativeIcon sf="folder" fallback="folder-outline" size={20} color={t.text} />
              <Text style={[s.dTitle, { color: t.text }]}>Projetos</Text>
            </PressableScale>
          </View>

          <Animated.FlatList
            data={items}
            itemLayoutAnimation={reduce || Platform.OS === 'web' ? undefined : LinearTransition.duration(220).easing(EASE_OUT)}
            keyExtractor={(it) => it.key}
            renderItem={renderItem}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 10, paddingBottom: footerBottom + 76 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={t.accent} />}
            ListEmptyComponent={
              <Text style={[s.sub, { color: t.muted, textAlign: 'center', marginTop: 30 }]}>
                {q ? 'Nenhuma conversa encontrada.' : archived ? 'Nenhuma conversa arquivada.' : 'Nenhuma conversa ainda.'}
              </Text>
            }
          />

          {/* rodapé flutuante de vidro */}
          <View style={[s.dFooter, { bottom: footerBottom }]} pointerEvents="box-none">
            <PressableScale
              scaleTo={0.94}
              onPress={() => {
                glassHaptic.light();
                onSettings();
              }}
              accessibilityLabel="Configurações"
            >
              <GlassSurface isInteractive style={s.circle46}>
                <NativeIcon sf="gearshape" fallback="settings-outline" size={21} color={t.text} />
              </GlassSurface>
            </PressableScale>
            <GlassSurface style={s.pill}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Pesquisar"
                placeholderTextColor={t.muted}
                selectionColor={t.accent}
                style={{ flex: 1, color: t.text, fontSize: 17, paddingVertical: 0, height: 46 }}
                clearButtonMode="while-editing"
                returnKeyType="search"
                autoCorrect={false}
              />
            </GlassSurface>
            <PressableScale
              scaleTo={0.94}
              onPress={() => {
                glassHaptic.light();
                onNew(proj);
              }}
              accessibilityLabel="Nova conversa"
              style={[s.circle46, { backgroundColor: t.isDark ? '#f2f2f4' : '#1a1a1c', alignItems: 'center', justifyContent: 'center' }]}
            >
              <NativeIcon sf="square.and.pencil" fallback="create-outline" size={21} color={t.isDark ? '#1a1a1c' : '#ffffff'} />
            </PressableScale>
          </View>

          {panel ? (
            <View style={[StyleSheet.absoluteFill, { zIndex: 30 }]}>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setPanel(null)} accessibilityLabel="Fechar" />
              <PopoverCard
                style={[
                  s.pop,
                  anchor
                    ? { top: anchor.top, bottom: anchor.bottom, right: anchor.right, transformOrigin: anchor.up ? 'bottom right' : 'top right' }
                    : panel === 'filter'
                      ? { top: insets.top + 190 }
                      : { top: insets.top + 56 },
                  { backgroundColor: panelBg, borderColor: hairline },
                ]}
              >
                <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                  {panel === 'filter'
                    ? filterRows.map((r) => popRow(r.label, r.icon, () => { r.onPress(); setPanel(null); }, r.on))
                    : [
                        popRow(
                          archived ? 'Voltar às conversas' : `Arquivadas (${archivedCount})`,
                          'archive-outline',
                          () => { setArchived((a) => !a); setPanel(null); },
                        ),
                        chats.length
                          ? popRow('Apagar todas', 'trash-outline', () => { setPanel(null); onClearAll(); }, false, true)
                          : null,
                      ]}
                </ScrollView>
              </PopoverCard>
            </View>
          ) : null}

          {menuFor ? (
            <View style={s.inlineOverlay}>
              <Pressable style={s.inlineScrim} onPress={() => setMenuFor(null)} accessibilityLabel="Fechar ações" />
              <View
                style={[
                  s.inlineCard,
                  { backgroundColor: t.bg, borderColor: t.border, paddingBottom: Math.max(insets.bottom, 16) + 8 },
                ]}
              >
                <View style={s.inlineHead}>
                  <Text style={[s.title, { color: t.text, flex: 1 }]} numberOfLines={1}>
                    {menuFor.title || 'Ações'}
                  </Text>
                  <IconBtn icon="close" size={16} color={t.muted} label="Fechar" onPress={() => setMenuFor(null)} />
                </View>
                <MenuGroup>
                  <MenuRow grouped icon="pin-outline" label={menuFor.pinned ? 'Desafixar' : 'Fixar'} onPress={() => { const c = menuFor; setMenuFor(null); onTogglePin(c); }} />
                  <MenuRow grouped icon="folder-outline" label="Mover para projeto" onPress={() => { const c = menuFor; setMenuFor(null); onMove(c); }} />
                  <MenuRow grouped icon="pencil-outline" label="Renomear" onPress={() => { const c = menuFor; setMenuFor(null); onRename(c); }} />
                  <MenuRow grouped icon="archive-outline" label={menuFor.archived ? 'Desarquivar' : 'Arquivar'} onPress={() => { const c = menuFor; setMenuFor(null); onToggleArchive(c); }} />
                </MenuGroup>
                <MenuGroup>
                  <MenuRow grouped icon="trash-outline" label="Apagar" danger onPress={() => { const c = menuFor; setMenuFor(null); onDelete(c); }} />
                </MenuGroup>
              </View>
            </View>
          ) : null}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

// ---------- menu de ações genérico ----------
export function ActionMenu({
  visible,
  title,
  items,
  onClose,
}: {
  visible: boolean;
  title?: string;
  items: MenuItem[];
  onClose: () => void;
}) {
  const list = items.filter(Boolean) as Exclude<MenuItem, null | false | undefined | ''>[];
  const normal = list.filter((it) => !it.danger);
  const destructive = list.filter((it) => it.danger);
  return (
    <Sheet visible={visible} title={title || 'Ações'} onClose={onClose}>
      {normal.length ? (
        <MenuGroup>
          {normal.map((it, i) => (
            <MenuRow
              key={i}
              grouped
              icon={it.icon}
              label={it.label}
              onPress={() => {
                onClose();
                setTimeout(it.onPress, 240);
              }}
            />
          ))}
        </MenuGroup>
      ) : null}
      {destructive.length ? (
        <MenuGroup>
          {destructive.map((it, i) => (
            <MenuRow
              key={i}
              grouped
              icon={it.icon}
              label={it.label}
              danger
              onPress={() => {
                onClose();
                setTimeout(it.onPress, 240);
              }}
            />
          ))}
        </MenuGroup>
      ) : null}
    </Sheet>
  );
}

// ---------- modelo / provedor / esforço ----------
export function autoModeStatus(info: any, bot: any, rt: any) {
  const eff = (v: string, g: any) => (v === 'on' ? true : v === 'off' ? false : !rt || Boolean(g));
  const bT = bot?.autoTier || '';
  const bP = bot?.autoProvider || '';
  const on = eff(bT, rt?.autoTier) || eff(bP, rt?.autoProvider);
  const locked = Boolean(info?.autoLock || info?.tierLock || info?.providerLock);
  let hint = 'Escolhe provedor e modelo pela complexidade da tarefa';
  if (!on) hint = 'Desligado nas Configurações: ligue o /auto para valer';
  else if (bT === 'off' && bP === 'off') hint = 'O bot ' + (bot?.name || 'bot') + ' fixa modelo e provedor';
  return { locked, on, hint };
}

export function modelLabel(chat: any, providers: any) {
  if (!chat || !providers?.providers?.length) return null;
  const prov = providers.providers.find((p: any) => p.id === chat.provider) || providers.providers[0];
  const agy = chat.provider === 'antigravity';
  const ds = chat.provider === 'deepseek';
  const id = agy
    ? chat.agyModel
    : (ds ? chat.dsModel || chat.model : chat.model) || chat.effModel || prov.defaultModel;
  const provModels = Array.isArray(prov?.models) ? prov.models : [];
  const m = provModels.find((x: any) => x.id === id);
  return {
    name: m ? m.label : id || provName(chat.provider),
    effort: (agy ? chat.agyEffort : chat.effort || chat.effEffort) || '',
  };
}

export function ModelPickerSheet({
  visible,
  chat,
  providers,
  usage,
  bots,
  onChange,
  onClose,
  autoMode,
  onAutoMode,
  autoBusy,
  lockHint,
}: {
  visible: boolean;
  chat: any;
  providers: any;
  usage: any;
  bots: Bot[];
  onChange: (b: any) => void;
  onClose: () => void;
  autoMode: { locked: boolean; hint: string };
  onAutoMode: (lock: boolean) => void;
  autoBusy: boolean;
  lockHint: string;
}) {
  const t = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    const x = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(x);
  }, [visible]);

  if (!chat || !providers?.providers?.length) {
    return (
      <Sheet visible={visible} title="Bot e Modelo" onClose={onClose}>
        <ActivityIndicator color={t.accent} />
      </Sheet>
    );
  }

  const prov = providers.providers.find((p: any) => p.id === chat.provider) || providers.providers[0];
  const models = Array.isArray(prov?.models) ? prov.models : [];
  const agy = chat.provider === 'antigravity';
  const ds = chat.provider === 'deepseek';
  const currentModel = agy ? chat.agyModel : ds ? chat.dsModel || chat.model : chat.model;
  const agyModel = agy && models.find((m: any) => m.id === chat.agyModel);
  const efforts: string[] = agy ? (agyModel ? agyModel.efforts || [] : []) : prov.efforts || [];
  const currentEffort = agy ? chat.agyEffort : chat.effort;
  const rawDef = (!currentModel && chat.effModel) || prov.defaultModel || '';
  const defObj = models.find((m: any) => m.id === rawDef);
  const defaultLabel = agy ? 'Modelo padrão' : `Padrão da conta (${defObj ? defObj.label : rawDef || '—'})`;
  const provLimit = getProviderPickerLimit(usage, prov.id, providers, now);
  const auto = !autoMode.locked;

  const limitSub = (lim: any) => {
    if (!lim) return undefined;
    const r = lim.resetsAt ? formatResetInfo(lim.resetsAt, now, 'pt-BR') : null;
    return r?.compactCountdown ? `Limite atingido · libera em ${r.compactCountdown}` : 'Limite atingido';
  };

  return (
    <Sheet visible={visible} title="Bot e Modelo" onClose={onClose}>
      {bots.length > 1 ? (
        <>
          <Label>Bot</Label>
          {lockHint ? <Text style={[s.sub, { color: t.muted }]}>{lockHint}</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {bots.map((b) => {
              const on = (chat.bot || 'default') === b.id;
              return (
                <Pressable
                  key={b.id}
                  disabled={Boolean(lockHint)}
                  onPress={() => {
                    if (!on) {
                      glassHaptic.selection();
                      onChange({ bot: b.id });
                    }
                  }}
                  style={[
                    s.botChip,
                    {
                      backgroundColor: on ? t.accent + '18' : t.card,
                      borderColor: on ? t.accent : t.border,
                    },
                    lockHint ? { opacity: 0.5 } : null,
                  ]}
                >
                  <BotAvatar bot={b} size={22} />
                  <Text
                    style={{ color: on ? t.accent : t.text, fontWeight: on ? '700' : '500', fontSize: 13.5 }}
                    numberOfLines={1}
                  >
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      <Label>Provedor</Label>
      <MenuGroup>
        <MenuRow
          grouped
          icon="color-wand-outline"
          label="Automático"
          sub={autoMode.hint}
          on={auto}
          disabled={autoBusy}
          onPress={() => {
            if (!auto) onAutoMode(false);
          }}
        />
        {providers.providers.map((p: any) => {
          const active = !auto && p.id === prov.id;
          const lim = p.installed ? getProviderPickerLimit(usage, p.id, providers, now) : null;
          return (
            <MenuRow
              key={p.id}
              grouped
              leading={<ProvIcon id={p.id} size={17} />}
              label={p.name}
              disabled={!p.installed}
              on={active}
              sub={!p.installed ? 'Não instalado' : limitSub(lim)}
              right={lim ? <Badge kind="err">{Math.round(lim.percent)}%</Badge> : undefined}
              onPress={() => {
                if (!active) {
                  if (p.id === chat.provider) onAutoMode(true);
                  else onChange({ provider: p.id });
                }
              }}
            />
          );
        })}
      </MenuGroup>

      {!auto ? (
        <>
          <Label>Modelo</Label>
          <MenuGroup inset={14}>
            <MenuRow
              grouped
              label={defaultLabel}
              on={!currentModel}
              onPress={() => {
                if (currentModel) {
                  onChange(agy ? { agyModel: '', agyEffort: '' } : ds ? { model: '', dsModel: '' } : { model: '' });
                }
              }}
            />
            {models.map((m: any) => {
              const active = currentModel === m.id;
              const ml = !provLimit
                ? getProviderLimitStatus(
                    usage,
                    {
                      ...chat,
                      provider: prov.id,
                      ...(agy ? { agyModel: m.id } : ds ? { model: m.id, dsModel: m.id } : { model: m.id }),
                    },
                    providers,
                    now,
                  )
                : null;
              return (
                <MenuRow
                  key={m.id}
                  grouped
                  label={m.label}
                  on={active}
                  sub={limitSub(ml)}
                  right={ml ? <Badge kind="err">{Math.round(ml.percent)}%</Badge> : undefined}
                  onPress={() => {
                    if (!active) {
                      onChange(
                        agy
                          ? { agyModel: m.id, agyEffort: '' }
                          : ds
                            ? { model: m.id, dsModel: m.id }
                            : { model: m.id },
                      );
                    }
                  }}
                />
              );
            })}
          </MenuGroup>

          {efforts.length ? (
            <>
              <Label>Esforço</Label>
              <SegmentedControl
                options={['', ...efforts].map((e) => ({ value: e, label: e || 'Padrão' }))}
                value={currentEffort || ''}
                onChange={(e) => onChange(agy ? { agyEffort: e } : { effort: e })}
              />
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

// ---------- limite do provedor ----------
export function LimitSheet({
  limit,
  refreshing,
  onRefresh,
  onSwitch,
  onClose,
}: {
  limit: any;
  refreshing: boolean;
  onRefresh: () => void;
  onSwitch: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!limit) return;
    const x = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(x);
  }, [limit]);
  if (!limit) return null;

  const r = formatResetInfo(limit.resetsAt, now, 'pt-BR');
  const p = limit.providerName || provName(limit.provider);
  const reason =
    limit.reason ||
    ({
      session: `Limite da sessão do ${p} atingido.`,
      weekly: `Limite semanal do ${p} atingido.`,
      balance: `Saldo do ${p} esgotado.`,
    } as any)[limit.kind] ||
    `O ${p} atingiu o limite de uso.`;

  return (
    <Sheet visible title="Limite de uso atingido" onClose={onClose}>
      <View style={s.inline}>
        <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning" size={20} color={t.warn} />
        <Text style={[s.title, { color: t.text, flex: 1 }]}>
          {p}
          {limit.groupLabel ? ' · ' + limit.groupLabel : ''}
        </Text>
        <Badge kind="err">{Math.round(Number(limit.percent) || 100)}%</Badge>
      </View>
      <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>{reason}</Text>
      <Text style={[s.sub, { color: t.muted }]}>Sua mensagem ficou no campo de texto; nada foi enviado.</Text>
      {limit.stale ? (
        <Text style={[s.sub, { color: t.warn }]}>Os dados de uso podem estar desatualizados.</Text>
      ) : null}
      <View style={[s.limitBox, { backgroundColor: t.card, borderColor: t.border }]}>
        {!limit.resetsAt ? (
          <>
            <Text style={{ color: t.text }}>Horário de liberação desconhecido</Text>
            <SmallBtn
              icon="refresh"
              label={refreshing ? 'Atualizando…' : 'Atualizar status'}
              busy={refreshing}
              onPress={onRefresh}
            />
          </>
        ) : r.expired ? (
          <>
            <Text style={{ color: t.text }}>O limite pode já ter sido liberado</Text>
            <SmallBtn
              icon="refresh"
              variant="primary"
              label="Atualizar status"
              busy={refreshing}
              onPress={onRefresh}
            />
          </>
        ) : (
          <>
            <Text style={[s.sub, { color: t.muted }]}>Libera em</Text>
            <Text style={{ color: t.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {r.countdown}
            </Text>
            {r.resetAtLabel ? <Text style={[s.sub, { color: t.muted }]}>{r.resetAtLabel}</Text> : null}
          </>
        )}
      </View>
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Fechar" onPress={onClose} />
        <SmallBtn icon="swap-horizontal" variant="primary" label="Trocar de provedor" onPress={onSwitch} />
      </View>
    </Sheet>
  );
}

// ---------- prompt de texto (renomear / corrigir) ----------
export function TextPromptSheet({
  visible,
  title,
  hint,
  label,
  initial = '',
  placeholder,
  multiline,
  okLabel = 'Salvar',
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  hint?: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  multiline?: boolean;
  okLabel?: string;
  onSubmit: (v: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const t = useTheme();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const openKey = `${visible ? 1 : 0}:${initial}`;
  const [prevKey, setPrevKey] = useState(openKey);
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    if (visible) setV(initial);
  }
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {hint ? <Text style={[s.sub, { color: t.muted }]}>{hint}</Text> : null}
      {label ? <Label>{label}</Label> : null}
      <Input
        value={v}
        onChangeText={setV}
        autoFocus
        placeholder={placeholder}
        multiline={multiline}
        style={multiline ? { minHeight: 96, textAlignVertical: 'top' } : undefined}
      />
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn
          label={okLabel}
          variant="primary"
          busy={busy}
          disabled={!v.trim()}
          onPress={async () => {
            setBusy(true);
            try {
              await onSubmit(v.trim());
            } finally {
              setBusy(false);
            }
          }}
        />
      </View>
    </Sheet>
  );
}

// ---------- tarefa paralela ----------
export function ParallelTaskSheet({
  visible,
  chatId,
  bots,
  onClose,
  onStarted,
}: {
  visible: boolean;
  chatId: string;
  bots: Bot[];
  onClose: () => void;
  onStarted: () => void;
}) {
  const t = useTheme();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [bot, setBot] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await chatApi.startTask({
        parentChatId: chatId,
        title: title.trim(),
        prompt: prompt.trim(),
        bot: bot || undefined,
        readOnly,
      });
      toast('Tarefa paralela iniciada');
      setTitle('');
      setPrompt('');
      onStarted();
      onClose();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title="Nova tarefa paralela" onClose={onClose}>
      <Text style={[s.sub, { color: t.muted }]}>
        Roda em segundo plano sem travar esta conversa e entrega o resultado aqui ao terminar.
      </Text>
      <Label>Título</Label>
      <Input value={title} onChangeText={setTitle} placeholder="Ex.: Pesquisar preços de voo" />
      <Label>Bot</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Bot desta conversa" on={!bot} onPress={() => setBot('')} />
        {bots.map((b) => (
          <Chip key={b.id} label={b.name} on={bot === b.id} onPress={() => setBot(b.id)} />
        ))}
      </ScrollView>
      <Label>Instrução completa</Label>
      <Input
        value={prompt}
        onChangeText={setPrompt}
        multiline
        placeholder="O que executar em paralelo..."
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />
      <View style={s.inline}>
        <Switch value={readOnly} onValueChange={setReadOnly} trackColor={{ true: t.accent }} />
        <Text style={{ color: t.text, fontSize: 15 }}>Modo somente leitura</Text>
      </View>
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn
          icon="layers-outline"
          variant="primary"
          label="Iniciar em paralelo"
          busy={busy}
          disabled={!title.trim() || !prompt.trim()}
          onPress={submit}
        />
      </View>
    </Sheet>
  );
}

// ---------- captura (ticket / memória / rascunho) ----------
const plain = (t: string) =>
  String(t || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>\-*+\s]+|[*_`~]+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

function suggestTitle(text: string, max = 80) {
  const lines = plain(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const line = lines.find((l) => !/^\(?(?:Áudio|Audio)\s+transcrito\b/i.test(l)) || lines[0] || '';
  const sentence = (line.match(/^(.{12,}?[.!?])(\s|$)/) || [])[1] || line;
  return sentence.length > max ? sentence.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : sentence;
}

const slugify = (t: string) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'nota-do-chat';

export function CaptureSheet({
  kind,
  m,
  chat,
  bots,
  onClose,
  onOpen,
}: {
  kind: 'ticket' | 'memory' | 'draft';
  m: Message;
  chat: Chat | null;
  bots: Bot[];
  onClose: () => void;
  onOpen: (route: string) => void;
}) {
  const t = useTheme();
  const toast = useToast();
  const text = String(m.text || m.transcript || '').trim();
  const botId = m.bot || chat?.bot || 'default';
  const botName = bots.find((b) => b.id === botId)?.name || botId;
  const when = m.at ? new Date(m.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const origin = `Origem: chat "${chat?.title || 'sem título'}" · ${m.role === 'user' ? 'mensagem do usuário' : 'resposta de ' + botName}${when ? ' em ' + when : ''}.`;

  const [f, setF] = useState(() => ({
    title: suggestTitle(text),
    description: kind === 'memory' ? plain(text).replace(/\s+/g, ' ').slice(0, 140) : text + '\n\n' + origin,
    priority: 'medium',
    bot: botId,
    type: 'project',
    body: kind === 'memory' ? text + '\n\n_' + origin + '_' : text,
    channel: 'whatsapp',
    to: '',
    subject: suggestTitle(text, 70),
  }));
  const set = (k: keyof typeof f) => (v: string) => setF((c) => ({ ...c, [k]: v }));
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      if (kind === 'ticket') {
        const r: any = await chatApi.addTicket({
          title: f.title.trim(),
          description: f.description,
          priority: f.priority,
          bot: f.bot,
        });
        const id = r?.id || r?.ticket?.id;
        toast(id ? `Ticket ${id} criado` : 'Ticket criado', 'ok', {
          label: 'Board',
          onPress: () => onOpen('/board'),
        });
      } else if (kind === 'memory') {
        await chatApi.saveLocalMemory({
          name: slugify(f.title),
          title: f.title.trim(),
          description: f.description.replace(/\n/g, ' ').trim(),
          type: f.type,
          body: f.body,
        });
        toast('Salvo na memória', 'ok', { label: 'Abrir', onPress: () => onOpen('/memory') });
      } else {
        await chatApi.addDraft({
          channel: f.channel,
          to: f.to.trim(),
          body: f.body,
          bot: botId,
          chatId: chat?.id || '',
          note: 'Criado a partir do chat',
          ...(f.channel === 'email' ? { subject: f.subject } : {}),
        });
        toast('Rascunho criado para revisão', 'ok', { label: 'Revisar', onPress: () => onOpen('/inbox') });
      }
      onClose();
    } catch (e: any) {
      toast(e.message, 'err');
      setBusy(false);
    }
  };

  const valid =
    kind === 'draft'
      ? Boolean(f.to.trim() && f.body.trim())
      : kind === 'memory'
        ? Boolean(f.title.trim() && f.body.trim())
        : Boolean(f.title.trim());

  return (
    <Sheet visible title={CAPTURE_KINDS[kind].label} onClose={onClose}>
      <View style={[s.quote, { borderLeftColor: t.accent }]}>
        <Text style={[s.sub, { color: t.muted }]} numberOfLines={5}>
          {plain(text)}
        </Text>
      </View>
      {kind === 'ticket' ? (
        <>
          <Label>Título</Label>
          <Input value={f.title} onChangeText={set('title')} maxLength={140} />
          <Label>Prioridade</Label>
          <SegmentedControl
            options={[
              { value: 'low', label: 'Baixa' },
              { value: 'medium', label: 'Média' },
              { value: 'high', label: 'Alta' },
            ]}
            value={f.priority}
            onChange={set('priority')}
          />
          <Label>Bot responsável</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {bots.map((b) => (
              <Chip key={b.id} label={b.name} on={f.bot === b.id} onPress={() => set('bot')(b.id)} />
            ))}
          </ScrollView>
          <Label>Descrição</Label>
          <Input
            value={f.description}
            onChangeText={set('description')}
            multiline
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
        </>
      ) : kind === 'memory' ? (
        <>
          <Label>Título</Label>
          <Input value={f.title} onChangeText={set('title')} maxLength={100} />
          <Label>Tipo</Label>
          <View style={[s.inline, { flexWrap: 'wrap' }]}>
            {[
              ['project', 'Projeto'],
              ['user', 'Sobre o usuário'],
              ['feedback', 'Preferência'],
              ['reference', 'Referência'],
            ].map(([v, l]) => (
              <Chip key={v} label={l} on={f.type === v} onPress={() => set('type')(v)} />
            ))}
          </View>
          <Label>Resumo (1 linha)</Label>
          <Input value={f.description} onChangeText={set('description')} maxLength={200} />
          <Label>Conteúdo</Label>
          <Input
            value={f.body}
            onChangeText={set('body')}
            multiline
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
          <Text style={[s.sub, { color: t.muted }]}>
            Vai para a memória geral (Memória › Local), compartilhada por todos os bots.
          </Text>
        </>
      ) : (
        <>
          <Label>Canal</Label>
          <SegmentedControl
            options={[
              { value: 'whatsapp', label: 'WhatsApp' },
              { value: 'email', label: 'E-mail' },
            ]}
            value={f.channel}
            onChange={set('channel')}
          />
          <Label>Para</Label>
          <Input
            value={f.to}
            onChangeText={set('to')}
            autoCapitalize="none"
            keyboardType={f.channel === 'email' ? 'email-address' : 'phone-pad'}
            placeholder={f.channel === 'email' ? 'nome@empresa.com' : '5511999998888'}
          />
          {f.channel === 'email' ? (
            <>
              <Label>Assunto</Label>
              <Input value={f.subject} onChangeText={set('subject')} maxLength={160} />
            </>
          ) : null}
          <Label>Mensagem</Label>
          <Input
            value={f.body}
            onChangeText={set('body')}
            multiline
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
          <Text style={[s.sub, { color: t.muted }]}>
            Nada é enviado agora: o rascunho fica aguardando sua aprovação na Action Inbox.
          </Text>
        </>
      )}
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn
          variant="primary"
          busy={busy}
          disabled={!valid}
          label={kind === 'ticket' ? 'Criar ticket' : kind === 'memory' ? 'Salvar' : 'Criar rascunho'}
          onPress={submit}
        />
      </View>
    </Sheet>
  );
}

// ---------- mover para projeto ----------
export function MoveProjectSheet({
  chat,
  projects,
  onSelect,
  onClose,
}: {
  chat: Chat;
  projects: any[];
  onSelect: (pid: string, p: any) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const list = (projects || []).filter((p) => p && !p.archived);
  return (
    <Sheet visible title="Mover para projeto" onClose={onClose}>
      <MenuGroup>
        <MenuRow
          grouped
          icon="close-circle-outline"
          label="Sem projeto"
          on={!chat.projectId}
          onPress={() => {
            onClose();
            onSelect('', null);
          }}
        />
        {list.map((p) => (
          <MenuRow
            key={p.id}
            grouped
            icon="folder-outline"
            label={p.name}
            sub={p.description || p.repo?.fullName || ''}
            on={chat.projectId === p.id}
            onPress={() => {
              onClose();
              onSelect(p.id, p);
            }}
          />
        ))}
      </MenuGroup>
      {!list.length ? (
        <Text style={[s.sub, { color: t.muted }]}>Nenhum projeto criado. Crie em Mais › Projetos.</Text>
      ) : null}
    </Sheet>
  );
}

// ---------- checkpoints / desfazer ----------
export function UndoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    chatApi
      .undoList()
      .then((r) => {
        setList(r || []);
        setErr('');
      })
      .catch((e) => setErr(e.message));

  useEffect(() => {
    if (visible) load();
  }, [visible]);

  const snap = async (repo: string, label: string) => {
    setBusy(true);
    try {
      await chatApi.undoSnapshot({ repo, label });
      toast('Snapshot criado (' + repo + ')');
      load();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title="Checkpoints e desfazer" onClose={onClose}>
      <Text style={[s.sub, { color: t.muted }]}>
        Crie pontos de restauração git antes de mudanças grandes e reverta em 1 toque.
      </Text>
      <View style={[s.inline, { flexWrap: 'wrap' }]}>
        <SmallBtn
          icon="add"
          variant="primary"
          label="Snapshot Ponte"
          disabled={busy}
          onPress={() => snap('claude-zap', 'Snapshot claude-zap')}
        />
        <SmallBtn
          icon="add"
          label="Snapshot Painel"
          disabled={busy}
          onPress={() => snap('agent-control-panel', 'Snapshot painel')}
        />
      </View>
      {err ? <Text style={{ color: t.danger }}>{err}</Text> : null}
      {!list ? (
        <ActivityIndicator color={t.accent} />
      ) : !list.length ? (
        <Text style={[s.sub, { color: t.muted }]}>Nenhum checkpoint salvo ainda.</Text>
      ) : null}
      {(list || []).map((cp) => (
        <View key={cp.id} style={[s.cp, { backgroundColor: t.card, borderColor: t.border }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={[s.inline, { flexWrap: 'wrap' }]}>
              <Text style={[s.title, { color: t.text }]}>{cp.label}</Text>
              <Badge>{cp.repo}</Badge>
              <Badge kind="info">{String(cp.ref || '').slice(0, 7)}</Badge>
            </View>
            <Text style={[s.sub, { color: t.muted }]}>
              {cp.at ? new Date(cp.at).toLocaleString('pt-BR') : ''} · {cp.files?.length || 0} arquivos alterados
            </Text>
          </View>
          <SmallBtn
            icon="arrow-undo"
            label="Restaurar"
            disabled={busy}
            onPress={async () => {
              if (
                !(await confirmAsk(
                  'Restaurar checkpoint?',
                  `Restaurar arquivos rastreados de "${cp.repo}" para "${cp.label}"? Um backup do estado atual será salvo antes.`,
                  'Restaurar',
                ))
              )
                return;
              setBusy(true);
              try {
                await chatApi.undoRestore(cp.id);
                toast('Checkpoint restaurado!');
                load();
              } catch (e: any) {
                toast(e.message, 'err');
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      ))}
    </Sheet>
  );
}

// ---------- texto selecionável ----------
export function SelectTextSheet({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Sheet visible title="Selecionar texto" onClose={onClose}>
      <Text selectable style={{ color: t.text, fontSize: 16, lineHeight: 23, paddingBottom: Math.min(insets.bottom, 34) }}>
        {text}
      </Text>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '500', flexShrink: 1 },
  sub: { fontSize: 12, lineHeight: 16 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 22, paddingRight: 12, paddingBottom: 8 },
  dBig: { fontSize: 34, fontWeight: '400', letterSpacing: -0.4, flex: 1, marginRight: 12 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  circle46: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pill: { flex: 1, height: 46, borderRadius: 23, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  dFooter: { position: 'absolute', left: 14, right: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  dRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 12, borderRadius: 16 },
  dTitle: { flex: 1, fontSize: 17, fontWeight: '400', letterSpacing: -0.2 },
  dHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 12, paddingTop: 18 },
  dHeadTxt: { fontSize: 14.5, fontWeight: '500' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, maxWidth: 150 },
  pop: { position: 'absolute', right: 14, width: 250, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 10 },
  botChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 185,
  },
  limitBox: {
    alignItems: 'center',
    gap: 6,
    padding: 16,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quote: { borderLeftWidth: 3, paddingLeft: 10 },
  cp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  inlineOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    zIndex: 20,
  },
  inlineScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  inlineCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 10,
  },
  inlineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
  },
});
