/* eslint-disable react-hooks/immutability -- shared values do Reanimated são mutados em worklets por design */
// Folhas e modais do Chat: lista de conversas, modelo/provedor/esforço, menu "mais", ações, limites, tarefas, captura, desfazer.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  useWindowDimensions,
  FlatList,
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
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Input, SegmentedControl } from '@/components/ui';
import { chatApi, type Bot, type Chat, type Message } from '@/lib/chat/bridge';
import {
  channelLabel,
  chatActivity,
  chatChannel,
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

const ago = (iso?: string) => {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(d)) return '';
  if (d < 60) return 'agora';
  if (d < 3600) return Math.floor(d / 60) + ' min';
  if (d < 86400) return Math.floor(d / 3600) + ' h';
  if (d < 86400 * 7) return Math.floor(d / 86400) + ' d';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

// ---------- drawer lateral (esquerda) ----------
// Desliza da borda esquerda (~85% da largura), backdrop acoplado ao deslocamento; fecha arrastando para a esquerda ou tocando fora.
function SideDrawer({ visible, title, onClose, right, children }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const W = Math.round(winW * 0.85);
  const [mounted, setMounted] = useState(visible);
  const x = useSharedValue(-W); // 0 = aberto, -W = fechado
  const unmount = useCallback(() => setMounted(false), []);

  useEffect(() => {
    if (visible) {
      setMounted(true); // eslint-disable-line react-hooks/set-state-in-effect
      x.value = -W;
      x.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
    } else if (mounted) {
      x.value = withTiming(-W, { duration: 220, easing: Easing.in(Easing.cubic) }, (fin) => {
        if (fin) scheduleOnRN(unmount);
      });
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(-12)
        .failOffsetY([-16, 16])
        .onUpdate((e) => {
          x.value = Math.min(0, e.translationX);
        })
        .onEnd((e) => {
          if (e.translationX < -W * 0.28 || e.velocityX < -600) scheduleOnRN(onClose);
          else x.value = withSpring(0, { damping: 28, stiffness: 320 });
        }),
    [W, onClose, x],
  );

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-W, 0], [0, 1], 'clamp') }));

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.42)' }, scrimStyle]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Fechar conversas" />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              {
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: W,
                backgroundColor: t.bg,
                borderTopRightRadius: 24,
                borderBottomRightRadius: 24,
                overflow: 'hidden',
                paddingTop: insets.top + 8,
                shadowColor: '#000',
                shadowOpacity: 0.3,
                shadowRadius: 20,
              },
              panelStyle,
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6, gap: 8 }}>
              <Text style={{ flex: 1, color: t.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 }}>{title}</Text>
              {right}
              <IconBtn icon="close" size={18} color={t.muted} label="Fechar" onPress={onClose} />
            </View>
            {children}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ---------- lista de conversas ----------
export function ChatListSheet({
  visible,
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
}: {
  visible: boolean;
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
}) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [chan, setChan] = useState('all');
  const [proj, setProj] = useState('');
  const [menuFor, setMenuFor] = useState<Chat | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);
  const insets = useSafeAreaInsets();
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible && menuFor) setMenuFor(null);
  }
  const channels = useMemo(() => linkedChannels(chats), [chats]);
  const projList = useMemo(() => (projects || []).filter((p) => p && !p.archived), [projects]);
  const projById = useMemo(() => Object.fromEntries(projList.map((p) => [p.id, p])), [projList]);
  const archivedCount = chats.filter((c) => c.archived).length;

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return chats
      .filter((c) => (archived ? Boolean(c.archived) : !c.archived))
      .filter((c) => matchesChannel(c, channels.length ? chan : 'all'))
      .filter((c) => !proj || (c.projectId || '') === proj)
      .filter((c) => !query || (c.title || '').toLowerCase().includes(query))
      .sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          String(chatActivity(b)).localeCompare(String(chatActivity(a))),
      );
  }, [chats, q, archived, chan, proj, channels.length]);

  const renderRow = ({ item: c }: { item: Chat }) => {
    const ch = chatChannel(c);
    const b = c.bot && c.bot !== 'default' ? bots[c.bot] : null;
    const p = !proj && c.projectId ? projById[c.projectId] || c.project : null;
    const active = c.id === current;
    return (
      <Pressable
        onPress={() => {
          glassHaptic.selection();
          onSelect(c.id);
        }}
        onLongPress={() => {
          glassHaptic.medium();
          setMenuFor(c);
        }}
        delayLongPress={320}
        style={({ pressed }) => [
          s.row,
          {
            backgroundColor: active ? t.accent + '18' : t.card,
            borderColor: active ? t.accent + '55' : t.border,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View style={[s.rowIc, { backgroundColor: t.sunken }]}>
          {c.running ? (
            <ActivityIndicator size="small" color={t.accent} />
          ) : c.pinned ? (
            <NativeIcon sf="pin.fill" fallback="pin" size={14} color={t.accent} />
          ) : ch === 'whatsapp' ? (
            <NativeIcon sf="message.fill" fallback="logo-whatsapp" size={15} color="#25d366" />
          ) : ch === 'telegram' ? (
            <NativeIcon sf="paperplane.fill" fallback="paper-plane" size={14} color="#2aabee" />
          ) : (
            <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={15} color={t.muted} />
          )}
        </View>
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <View style={s.inline}>
            <Text
              style={[
                s.title,
                { color: active ? t.accent : t.text },
                c.unread && !active && { fontWeight: '700' },
              ]}
              numberOfLines={1}
            >
              {c.title}
            </Text>
            {isLiveSession(c) ? <Badge kind="ok">ao vivo</Badge> : null}
            {c.pendingPrompt ? (
              <View style={[s.dot, { backgroundColor: t.danger }]} />
            ) : c.unread && !active ? (
              <View style={[s.dot, { backgroundColor: t.warn }]} />
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <ProvIcon id={c.provider} size={12} />
            <Text style={[s.sub, { color: t.muted, flex: 1 }]} numberOfLines={1}>
              {p ? p.name + ' · ' : ''}
              {b ? b.name + ' · ' : ''}
              {provName(c.provider)} · {c.totals?.runs ?? 0} msgs · {ago(chatActivity(c))}
            </Text>
          </View>
        </View>
        <IconBtn
          icon="ellipsis-horizontal"
          size={16}
          color={t.muted}
          label="Ações"
          onPress={() => {
            glassHaptic.light();
            setMenuFor(c);
          }}
        />
      </Pressable>
    );
  };

  return (
    <SideDrawer
      visible={visible}
      title="Conversas"
      onClose={onClose}
      right={
        <IconBtn
          icon="create-outline"
          label="Nova conversa"
          color={t.accent}
          onPress={() => {
            glassHaptic.light();
            onNew(proj);
          }}
        />
      }
    >
      <View style={{ paddingHorizontal: 16, paddingTop: 6, gap: 8 }}>
        <View style={[s.search, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="magnifyingglass" fallback="search" size={15} color={t.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Buscar conversas"
            placeholderTextColor={t.muted}
            selectionColor={t.accent}
            style={{ flex: 1, color: t.text, fontSize: 15, paddingVertical: 9 }}
            clearButtonMode="while-editing"
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {channels.length
            ? ['all', 'web', ...channels].map((c) => (
                <Chip
                  key={c}
                  label={c === 'all' ? 'Todas' : channelLabel(c)}
                  on={chan === c}
                  onPress={() => setChan(c)}
                />
              ))
            : null}
          {projList.length ? (
            <Chip
              label="Todos os projetos"
              on={!proj}
              onPress={() => setProj('')}
              icon="folder-open-outline"
            />
          ) : null}
          {projList.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              icon="folder-outline"
              on={proj === p.id}
              onPress={() => setProj(proj === p.id ? '' : p.id)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        renderItem={renderRow}
        contentContainerStyle={{ padding: 14, gap: 6, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={t.accent} />}
        ListEmptyComponent={
          <Text style={[s.sub, { color: t.muted, textAlign: 'center', marginTop: 30 }]}>
            {q ? 'Nenhuma conversa encontrada.' : archived ? 'Nenhuma conversa arquivada.' : 'Nenhuma conversa ainda.'}
          </Text>
        }
        ListFooterComponent={
          archivedCount > 0 || archived || chats.length ? (
            <View style={{ paddingTop: 12, paddingBottom: 8 }}>
              <MenuGroup>
                {archivedCount > 0 || archived ? (
                  <MenuRow
                    grouped
                    icon="archive-outline"
                    label={archived ? 'Voltar às conversas' : `Arquivadas (${archivedCount})`}
                    onPress={() => setArchived((a) => !a)}
                  />
                ) : null}
                {chats.length ? (
                  <MenuRow
                    grouped
                    icon="trash-outline"
                    danger
                    label="Apagar todas as conversas"
                    onPress={onClearAll}
                  />
                ) : null}
              </MenuGroup>
            </View>
          ) : undefined
        }
      />

      {menuFor ? (
        <View style={s.inlineOverlay}>
          <Pressable style={s.inlineScrim} onPress={() => setMenuFor(null)} accessibilityLabel="Fechar ações" />
          <View
            style={[
              s.inlineCard,
              {
                backgroundColor: t.bg,
                borderColor: t.border,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            <View style={s.inlineHead}>
              <Text style={[s.title, { color: t.text, flex: 1 }]} numberOfLines={1}>
                {menuFor.title || 'Ações'}
              </Text>
              <IconBtn icon="close" size={16} color={t.muted} label="Fechar" onPress={() => setMenuFor(null)} />
            </View>
            <MenuGroup>
              <MenuRow
                grouped
                icon="pin-outline"
                label={menuFor.pinned ? 'Desafixar' : 'Fixar'}
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  onTogglePin(target);
                }}
              />
              <MenuRow
                grouped
                icon="folder-outline"
                label="Mover para projeto"
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  onMove(target);
                }}
              />
              <MenuRow
                grouped
                icon="pencil-outline"
                label="Renomear"
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  onRename(target);
                }}
              />
              <MenuRow
                grouped
                icon="archive-outline"
                label={menuFor.archived ? 'Desarquivar' : 'Arquivar'}
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  onToggleArchive(target);
                }}
              />
            </MenuGroup>
            <MenuGroup>
              <MenuRow
                grouped
                icon="trash-outline"
                label="Apagar"
                danger
                onPress={() => {
                  const target = menuFor;
                  setMenuFor(null);
                  onDelete(target);
                }}
              />
            </MenuGroup>
          </View>
        </View>
      ) : null}
    </SideDrawer>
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
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowIc: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  sub: { fontSize: 12.5, lineHeight: 17 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12 },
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
