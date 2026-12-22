// Peças de UI das telas operacionais adaptadas ao Liquid Glass iOS 26 com useTheme().
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';
import { darkTheme, useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic, type IoniconsName } from '@/components/glass';

export type IconName = IoniconsName;

const ICON_TO_SF: Partial<Record<IoniconsName, SFSymbol>> = {
  add: 'plus',
  'alarm-outline': 'alarm',
  'albums-outline': 'square.stack',
  'alert-circle': 'exclamationmark.circle.fill',
  'alert-circle-outline': 'exclamationmark.circle',
  'calendar-outline': 'calendar',
  'cash-outline': 'dollarsign.circle',
  chatbubble: 'bubble.left.fill',
  'chatbubble-ellipses-outline': 'bubble.left.and.bubble.right',
  'chatbubble-outline': 'bubble.left',
  'chatbubbles-outline': 'bubble.left.and.bubble.right',
  'checkbox-outline': 'checkmark.square',
  checkmark: 'checkmark',
  'checkmark-circle': 'checkmark.circle.fill',
  'checkmark-circle-outline': 'checkmark.circle',
  'chevron-down': 'chevron.down',
  'chevron-forward': 'chevron.right',
  close: 'xmark',
  'create-outline': 'square.and.pencil',
  'cube-outline': 'shippingbox',
  'ellipse-outline': 'circle',
  'eye-outline': 'eye',
  'file-tray-outline': 'tray',
  flash: 'bolt.fill',
  'flash-outline': 'bolt',
  'git-branch-outline': 'arrow.triangle.branch',
  'git-network-outline': 'point.3.connected.trianglepath.dotted',
  'globe-outline': 'globe',
  'hardware-chip-outline': 'cpu',
  'information-circle-outline': 'info.circle',
  'key-outline': 'key',
  'locate-outline': 'scope',
  'lock-closed-outline': 'lock.fill',
  mail: 'envelope.fill',
  'mail-outline': 'envelope',
  'newspaper-outline': 'newspaper',
  notifications: 'bell.fill',
  'notifications-off-outline': 'bell.slash',
  'notifications-outline': 'bell',
  'options-outline': 'slider.horizontal.3',
  pause: 'pause.fill',
  'phone-portrait-outline': 'iphone',
  play: 'play.fill',
  'play-outline': 'play',
  'pulse-outline': 'waveform.path.ecg',
  refresh: 'arrow.clockwise',
  'rocket-outline': 'paperplane',
  search: 'magnifyingglass',
  send: 'paperplane.fill',
  'send-outline': 'paperplane',
  'settings-outline': 'gearshape',
  'shield-checkmark': 'checkmark.shield.fill',
  sparkles: 'sparkles',
  'sparkles-outline': 'sparkles',
  'star-outline': 'star',
  stop: 'stop.fill',
  sunny: 'sun.max.fill',
  'sunny-outline': 'sun.max',
  'swap-horizontal': 'arrow.left.arrow.right',
  'time-outline': 'clock',
  'trash-outline': 'trash',
  'warning-outline': 'exclamationmark.triangle',
};

export function iconToSf(icon: IoniconsName): SFSymbol {
  return ICON_TO_SF[icon] || 'circle.fill';
}

export const haptic = (kind: 'light' | 'medium' | 'select' = 'light') => {
  if (kind === 'select') glassHaptic.selection();
  else if (kind === 'medium') glassHaptic.medium();
  else glassHaptic.light();
};

export function confirmAsk(
  title: string,
  message = '',
  okLabel = 'Confirmar',
  destructive = true,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.([title, message].filter(Boolean).join('\n\n')) ?? false);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message || undefined,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: okLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

// ---------- cores / badges ----------
export type Kind = 'ok' | 'warn' | 'err' | 'muted' | 'info';

export function resolveKindColor(t: ThemeColors, kind: Kind): string {
  if (kind === 'ok') return t.ok;
  if (kind === 'warn') return t.warn;
  if (kind === 'err') return t.danger;
  if (kind === 'info') return t.accent;
  return t.muted;
}

// Mantido para compatibilidade com telas ainda não migradas para useTheme().
export const kindColor = (kind: Kind): string => resolveKindColor(darkTheme, kind);

export function useKindColor(kind: Kind): string {
  const t = useTheme();
  return resolveKindColor(t, kind);
}

export function Badge({
  kind = 'muted',
  children,
  small,
}: {
  kind?: Kind;
  children: React.ReactNode;
  small?: boolean;
}) {
  const t = useTheme();
  const c = resolveKindColor(t, kind);
  const bg = kind === 'muted' ? t.sunken : c + '1f';
  const border = kind === 'muted' ? t.border : c + '55';
  return (
    <View style={[k.badge, { borderColor: border, backgroundColor: bg }, small && { paddingVertical: 1 }]}>
      <Text style={[k.badgeText, { color: c }, small && { fontSize: 10.5 }]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

export function IconBtn({
  icon,
  sf,
  onPress,
  label,
  size = 20,
  color,
  disabled,
  style,
  bg,
}: {
  icon: IconName;
  sf?: SFSymbol;
  onPress?: () => void;
  label: string;
  size?: number;
  color?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  bg?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      disabled={disabled}
      onPress={() => {
        glassHaptic.light();
        onPress?.();
      }}
      style={({ pressed }) => [
        k.iconBtn,
        bg ? { backgroundColor: bg } : null,
        { opacity: disabled ? 0.4 : pressed ? 0.55 : 1 },
        style,
      ]}
    >
      <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={size} color={color ?? t.text} />
    </Pressable>
  );
}

export function Chip({
  label,
  on,
  onPress,
  icon,
  sf,
  leading,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  icon?: IconName;
  sf?: SFSymbol;
  leading?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        glassHaptic.selection();
        onPress?.();
      }}
      style={({ pressed }) => [
        k.chip,
        {
          backgroundColor: on ? t.accent : t.sunken,
          borderColor: on ? t.accent : t.border,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      {leading ? (
        leading
      ) : icon ? (
        <NativeIcon
          sf={sf || iconToSf(icon)}
          fallback={icon}
          size={13}
          color={on ? t.accentText : t.muted}
          weight="semibold"
        />
      ) : null}
      <Text style={[k.chipText, { color: on ? t.accentText : t.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SmallBtn({
  label,
  onPress,
  icon,
  sf,
  variant = 'ghost',
  disabled,
  busy,
  block,
}: {
  label?: string;
  onPress: () => void;
  icon?: IconName;
  sf?: SFSymbol;
  variant?: 'primary' | 'ghost' | 'danger' | 'warn';
  disabled?: boolean;
  busy?: boolean;
  block?: boolean;
}) {
  const t = useTheme();
  const bg =
    variant === 'primary'
      ? t.accent
      : variant === 'danger'
        ? t.danger
        : variant === 'warn'
          ? t.warn
          : t.sunken;
  const fg = variant === 'ghost' ? t.text : t.accentText;
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={() => {
        if (variant === 'danger' || variant === 'warn') glassHaptic.warning();
        else glassHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        k.small,
        block && { alignSelf: 'stretch', justifyContent: 'center' },
        {
          backgroundColor: bg,
          opacity: disabled ? 0.45 : pressed ? 0.76 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={14} color={fg} weight="semibold" />
      ) : null}
      {label ? <Text style={{ color: fg, fontWeight: '600', fontSize: 13.5 }}>{label}</Text> : null}
    </Pressable>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={[k.label, { color: t.muted }]}>{children}</Text>;
}

// Cartão de seção estilo iOS 26 Inset Grouped Card (radius 22).
export function Section({
  icon,
  sf,
  leading,
  title,
  count,
  countKind,
  live,
  right,
  children,
  style,
}: {
  icon?: IconName;
  sf?: SFSymbol;
  leading?: React.ReactNode;
  title: string;
  count?: number | string;
  countKind?: Kind;
  live?: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        k.section,
        {
          backgroundColor: t.card,
          borderRadius: t.radius,
          borderColor: t.border,
        },
        style,
      ]}
    >
      <View style={k.sectionHead}>
        {leading ? (
          <View style={[k.secIc, { backgroundColor: t.sunken }]}>{leading}</View>
        ) : icon ? (
          <View style={[k.secIc, { backgroundColor: t.accent + '1a' }]}>
            <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={15} color={t.accent} weight="semibold" />
          </View>
        ) : null}
        <Text style={[k.sectionTitle, { color: t.text }]} numberOfLines={1}>
          {title}
        </Text>
        {live ? (
          <View style={[k.live, { backgroundColor: t.ok + '1a' }]}>
            <View style={[k.liveDot, { backgroundColor: t.ok }]} />
            <Text style={{ color: t.ok, fontSize: 11.5, fontWeight: '700' }}>{live}</Text>
          </View>
        ) : count !== undefined ? (
          <Badge kind={countKind || 'muted'}>{String(count)}</Badge>
        ) : null}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      {children}
    </View>
  );
}

export function Empty({
  icon = 'checkmark-circle-outline',
  tone = 'ok',
  title,
  text,
  children,
}: {
  icon?: IconName;
  tone?: Kind;
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  const c = resolveKindColor(t, tone);
  return (
    <View style={k.empty}>
      <View style={[k.emptyIc, { backgroundColor: c + '1f' }]}>
        <NativeIcon sf={iconToSf(icon)} fallback={icon} size={20} color={c} weight="semibold" />
      </View>
      <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }}>{title}</Text>
      {text ? <Text style={{ color: t.muted, fontSize: 13.5, textAlign: 'center', lineHeight: 19 }}>{text}</Text> : null}
      {children}
    </View>
  );
}

export function Skeleton({ rows = 2, height = 56 }: { rows?: number; height?: number }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{ height, borderRadius: t.radius, backgroundColor: t.card, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, opacity: 0.6 }}
        />
      ))}
    </View>
  );
}

export function ErrorLine({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  const t = useTheme();
  if (!error) return null;
  return (
    <View style={[k.errBox, { backgroundColor: t.danger + '16', borderColor: t.danger + '55' }]}>
      <NativeIcon sf="exclamationmark.circle.fill" fallback="alert-circle-outline" size={16} color={t.danger} />
      <Text style={{ color: t.danger, flex: 1, fontSize: 13.5, fontWeight: '500' }}>{error}</Text>
      {onRetry ? (
        <Pressable
          onPress={() => {
            glassHaptic.light();
            onRetry();
          }}
          hitSlop={8}
        >
          <Text style={{ color: t.accent, fontWeight: '700', fontSize: 13 }}>Tentar de novo</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// Tela rolável com pull-to-refresh e fundo dinâmico.
export function Page({
  children,
  onRefresh,
  refreshing = false,
  bottomInset = 24,
}: {
  children: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  bottomInset?: number;
}) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: bottomInset + 24 }}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} colors={[t.accent]} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

// Folha inferior estilo iOS 26 com grabber, safe area e teclado.
export function Sheet({
  visible,
  title,
  onClose,
  children,
  full = false,
  right,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
  full?: boolean;
  right?: React.ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const sheetBottom = Math.min(Math.max(insets.bottom, 20), 34);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={k.scrim} onPress={onClose} accessibilityLabel="Fechar" />
        <View
          style={[
            k.sheet,
            {
              backgroundColor: t.bg,
              borderColor: t.border,
            },
            full && { height: '90%' },
          ]}
        >
          <View style={[k.grabber, { backgroundColor: t.sep }]} />
          {title || right ? (
            <View style={k.sheetHead}>
              <Text style={[k.sheetTitle, { color: t.text }]} numberOfLines={1}>
                {title}
              </Text>
              {right}
              <Pressable
                onPress={() => {
                  glassHaptic.light();
                  onClose();
                }}
                hitSlop={10}
                accessibilityLabel="Fechar"
                style={({ pressed }) => [
                  k.closePill,
                  { backgroundColor: t.sunken, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <NativeIcon sf="xmark" fallback="close" size={14} color={t.muted} weight="bold" />
              </Pressable>
            </View>
          ) : null}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: sheetBottom + 16 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function MenuRow({
  icon,
  label,
  sub,
  onPress,
  danger,
  right,
  disabled,
  on,
}: {
  icon?: IconName;
  label: string;
  sub?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: React.ReactNode;
  disabled?: boolean;
  on?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      disabled={disabled || !onPress}
      onPress={() => {
        if (danger) glassHaptic.warning();
        else glassHaptic.selection();
        onPress?.();
      }}
      style={({ pressed }) => [
        k.row,
        {
          backgroundColor: t.sunken,
          borderColor: on ? t.accent : 'transparent',
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
        },
      ]}
    >
      {icon ? (
        <View style={[k.rowIc, { backgroundColor: (danger ? t.danger : t.accent) + '1c' }]}>
          <NativeIcon
            sf={iconToSf(icon)}
            fallback={icon}
            size={16}
            color={danger ? t.danger : t.accent}
            weight="semibold"
          />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[k.rowLabel, { color: danger ? t.danger : t.text }]} numberOfLines={2}>
          {label}
        </Text>
        {sub ? (
          <Text style={[k.rowSub, { color: t.muted }]} numberOfLines={3}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {on ? <NativeIcon sf="checkmark" fallback="checkmark" size={16} color={t.accent} weight="bold" /> : null}
    </Pressable>
  );
}

// ---------- toast ----------
type ToastItem = { id: number; text: string; kind: 'ok' | 'err'; action?: { label: string; onPress: () => void } };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err', action?: ToastItem['action']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const insets = useSafeAreaInsets();
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok', action?: ToastItem['action']) => {
    const id = ++n.current;
    setItems((x) => [...x.slice(-2), { id, text, kind, action }]);
    if (kind === 'err') glassHaptic.error();
    else glassHaptic.light();
    setTimeout(() => setItems((x) => x.filter((it) => it.id !== id)), action ? 5000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      <View style={{ flex: 1 }}>
        {children}
        <View pointerEvents="box-none" style={[k.toastWrap, { top: insets.top + 10 }]}>
          {items.map((it) => (
            <GlassSurface key={it.id} style={[k.toast, it.kind === 'err' && { borderColor: t.danger }]}>
              <NativeIcon
                sf={it.kind === 'err' ? 'exclamationmark.circle.fill' : 'checkmark.circle.fill'}
                fallback={it.kind === 'err' ? 'alert-circle' : 'checkmark-circle'}
                size={18}
                color={it.kind === 'err' ? t.danger : t.ok}
              />
              <Text style={[k.toastText, { color: t.text }]}>{it.text}</Text>
              {it.action ? (
                <Pressable
                  onPress={() => {
                    it.action!.onPress();
                    setItems((x) => x.filter((y) => y.id !== it.id));
                  }}
                >
                  <Text style={{ color: t.accent, fontWeight: '700', fontSize: 13.5 }}>{it.action.label}</Text>
                </Pressable>
              ) : null}
            </GlassSurface>
          ))}
        </View>
      </View>
    </ToastCtx.Provider>
  );
}

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export function useOpsStyles() {
  const t = useTheme();
  return {
    muted: { color: t.muted, fontSize: 13, lineHeight: 18 } as const,
    text: { color: t.text, fontSize: 15, lineHeight: 21 } as const,
    input: {
      backgroundColor: t.sunken,
      color: t.text,
      borderRadius: 14,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontSize: 15,
    } as const,
    pre: {
      fontFamily: mono,
      fontSize: 12,
      color: t.text,
      backgroundColor: t.isDark ? t.cardAlt : t.sunken,
      padding: 10,
      borderRadius: 12,
    } as const,
  };
}

export const kitStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  // Mantidos para compatibilidade com telas ainda não migradas para useOpsStyles()/useTheme().
  muted: { color: darkTheme.muted, fontSize: 12.5 },
  text: { color: darkTheme.text, fontSize: 15 },
  card: {
    backgroundColor: darkTheme.card,
    borderRadius: 16,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: darkTheme.border,
  },
  pre: {
    fontFamily: mono,
    fontSize: 12,
    color: darkTheme.text,
    backgroundColor: darkTheme.cardAlt,
    padding: 8,
    borderRadius: 8,
  },
  input: {
    backgroundColor: darkTheme.cardAlt,
    color: darkTheme.text,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
});

const k = StyleSheet.create({
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '600' },
  iconBtn: { padding: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 13, fontWeight: '600' },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, alignSelf: 'flex-start' },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4, paddingHorizontal: 4 },
  section: { padding: 16, gap: 12, borderWidth: StyleSheet.hairlineWidth },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secIc: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1, letterSpacing: -0.2 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 14 },
  emptyIc: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  errBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { marginTop: 'auto', maxHeight: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: StyleSheet.hairlineWidth },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginTop: 8, marginBottom: 4 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 8, gap: 8 },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  closePill: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1 },
  rowIc: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 12.5, marginTop: 1, lineHeight: 17 },
  toastWrap: { position: 'absolute', left: 14, right: 14, gap: 6, zIndex: 99 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 11 },
  toastText: { flex: 1, fontSize: 14, fontWeight: '500' },
});
