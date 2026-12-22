// Peças de UI próprias do Chat adaptadas ao Liquid Glass iOS 26 com useTheme().
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic, type IoniconsName } from '@/components/glass';

export type IconName = IoniconsName;

const ICON_TO_SF: Partial<Record<IoniconsName, SFSymbol>> = {
  add: 'plus',
  'alert-circle': 'exclamationmark.circle.fill',
  'archive-outline': 'archivebox',
  'arrow-down': 'arrow.down',
  'arrow-forward': 'arrow.right',
  'arrow-forward-outline': 'arrow.right',
  'arrow-undo': 'arrow.uturn.backward',
  'arrow-undo-outline': 'arrow.uturn.backward',
  'arrow-up': 'arrow.up',
  'bookmark-outline': 'bookmark',
  'calendar-outline': 'calendar',
  'call-outline': 'phone',
  'camera-outline': 'camera.fill',
  'chatbubble-outline': 'bubble.left',
  'checkbox-outline': 'checkmark.square',
  checkmark: 'checkmark',
  'checkmark-circle': 'checkmark.circle.fill',
  'checkmark-done-outline': 'checkmark.circle',
  'chevron-back': 'chevron.left',
  'chevron-down': 'chevron.down',
  'chevron-forward': 'chevron.right',
  close: 'xmark',
  'close-circle-outline': 'xmark.circle',
  'color-wand-outline': 'wand.and.stars',
  'construct-outline': 'wrench.and.screwdriver',
  'copy-outline': 'doc.on.doc',
  'create-outline': 'square.and.pencil',
  'desktop-outline': 'desktopcomputer',
  'document-attach-outline': 'doc.fill',
  'document-text-outline': 'doc.text',
  'download-outline': 'arrow.down.circle',
  'ellipsis-horizontal': 'ellipsis',
  'ellipsis-horizontal-circle-outline': 'ellipsis.circle',
  'flag-outline': 'flag',
  'folder-open-outline': 'folder',
  'folder-outline': 'folder',
  'git-branch-outline': 'arrow.triangle.branch',
  'git-network-outline': 'point.3.connected.trianglepath.dotted',
  'hardware-chip-outline': 'cpu',
  'headset-outline': 'headphones',
  'help-circle-outline': 'questionmark.circle',
  'images-outline': 'photo.on.rectangle',
  'layers-outline': 'square.stack.3d.up',
  'list-outline': 'list.bullet',
  'lock-closed': 'lock.fill',
  'lock-closed-outline': 'lock.fill',
  'logo-whatsapp': 'message.fill',
  'mail-outline': 'envelope',
  menu: 'line.3.horizontal',
  mic: 'mic.fill',
  'paper-plane': 'paperplane.fill',
  pause: 'pause.fill',
  'pencil-outline': 'pencil',
  'people-outline': 'person.2',
  pin: 'pin.fill',
  'pin-outline': 'pin',
  play: 'play.fill',
  refresh: 'arrow.clockwise',
  'refresh-circle-outline': 'arrow.clockwise',
  'refresh-outline': 'arrow.clockwise',
  'return-up-back-outline': 'arrowshape.turn.up.left',
  search: 'magnifyingglass',
  'search-outline': 'magnifyingglass',
  'server-outline': 'server.rack',
  sparkles: 'sparkles',
  'sparkles-outline': 'sparkles',
  stop: 'stop.fill',
  'stop-circle-outline': 'stop.circle',
  'swap-horizontal': 'arrow.left.arrow.right',
  'text-outline': 'text.cursor',
  'ticket-outline': 'ticket',
  'trash-outline': 'trash',
  'videocam-outline': 'video',
  'volume-high-outline': 'speaker.wave.2',
  'volume-medium-outline': 'speaker.wave.2',
  'volume-mute-outline': 'speaker.slash',
  warning: 'exclamationmark.triangle.fill',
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

type BadgeKind = 'ok' | 'warn' | 'err' | 'muted' | 'info';

export function Badge({ kind = 'muted', children }: { kind?: BadgeKind; children: React.ReactNode }) {
  const t = useTheme();
  const c =
    kind === 'ok'
      ? t.ok
      : kind === 'warn'
        ? t.warn
        : kind === 'err'
          ? t.danger
          : kind === 'info'
            ? t.accent
            : t.muted;
  const bg = kind === 'muted' ? t.sunken : c + '1f';
  const border = kind === 'muted' ? t.border : c + '55';
  return (
    <View style={[k.badge, { borderColor: border, backgroundColor: bg }]}>
      <Text style={[k.badgeText, { color: c }]} numberOfLines={1}>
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
  const tint = color ?? t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        k.iconBtn,
        bg ? { backgroundColor: bg } : null,
        { opacity: disabled ? 0.4 : pressed ? 0.55 : 1 },
        style,
      ]}
    >
      <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={size} color={tint} />
    </Pressable>
  );
}

export function Chip({
  label,
  on,
  onPress,
  icon,
  sf,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  icon?: IconName;
  sf?: SFSymbol;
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
      {icon ? (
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

// Folha inferior (bottom sheet) estilo iOS 26 com grabber, safe area e teclado.
export function Sheet({
  visible,
  title,
  onClose,
  children,
  scroll = true,
  full = false,
  right,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
  scroll?: boolean;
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
            full && { height: '88%' },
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
          {scroll ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: sheetBottom + 16 }}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Grupo estilo iOS Inset Grouped List para usar dentro de folhas.
export function MenuGroup({
  children,
  inset = 54,
}: {
  children: React.ReactNode;
  inset?: number;
}) {
  const t = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  if (!items.length) return null;
  return (
    <View
      style={[
        k.group,
        {
          backgroundColor: t.card,
          borderColor: t.border,
          borderRadius: t.radius,
        },
      ]}
    >
      {items.map((child, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 ? <View style={[k.hairline, { backgroundColor: t.sep, marginLeft: inset }]} /> : null}
          {child}
        </React.Fragment>
      ))}
    </View>
  );
}

// Linha de menu (iOS Grouped Row).
export function MenuRow({
  icon,
  sf,
  leading,
  label,
  sub,
  onPress,
  danger,
  right,
  disabled,
  on,
  grouped = false,
}: {
  icon?: IconName;
  sf?: SFSymbol;
  leading?: React.ReactNode;
  label: string;
  sub?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: React.ReactNode;
  disabled?: boolean;
  on?: boolean;
  grouped?: boolean;
}) {
  const t = useTheme();
  const c = danger ? t.danger : t.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        if (danger) glassHaptic.warning();
        else glassHaptic.selection();
        onPress?.();
      }}
      style={({ pressed }) => [
        grouped ? k.rowGrouped : k.row,
        !grouped && {
          backgroundColor: t.card,
          borderColor: on ? t.accent : t.border,
        },
        grouped && pressed && { backgroundColor: t.sunken },
        !grouped && { opacity: disabled ? 0.45 : pressed ? 0.72 : 1 },
        grouped && disabled && { opacity: 0.45 },
      ]}
    >
      {leading ? (
        <View style={[k.rowIc, { backgroundColor: t.sunken }]}>{leading}</View>
      ) : icon ? (
        <View
          style={[
            k.rowIc,
            { backgroundColor: danger ? t.danger + '1c' : t.accent + '1a' },
          ]}
        >
          <NativeIcon
            sf={sf || iconToSf(icon)}
            fallback={icon}
            size={16}
            color={danger ? t.danger : t.accent}
            weight="semibold"
          />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[k.rowLabel, { color: c }]} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={[k.rowSub, { color: t.muted }]} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {on ? <NativeIcon sf="checkmark" fallback="checkmark" size={16} color={t.accent} weight="bold" /> : null}
    </Pressable>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={[k.label, { color: t.muted }]}>{children}</Text>;
}

export function SmallBtn({
  label,
  onPress,
  icon,
  sf,
  variant = 'ghost',
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  sf?: SFSymbol;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}) {
  const t = useTheme();
  const bg = variant === 'primary' ? t.accent : variant === 'danger' ? t.danger : t.sunken;
  const fg = variant === 'ghost' ? t.text : t.accentText;
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={() => {
        if (variant === 'danger') glassHaptic.warning();
        else glassHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        k.small,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.72 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={14} color={fg} weight="semibold" />
      ) : null}
      <Text style={{ color: fg, fontWeight: '600', fontSize: 13.5 }}>{label}</Text>
    </Pressable>
  );
}

// ---------- toast ----------
type ToastAction = { label: string; onPress: () => void };
type ToastItem = { id: number; text: string; kind: 'ok' | 'err'; action?: ToastAction };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err', action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const insets = useSafeAreaInsets();
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok', action?: ToastAction) => {
    const id = ++n.current;
    setItems((x) => [...x.slice(-2), { id, text, kind, action }]);
    if (kind === 'err') glassHaptic.error();
    else glassHaptic.light();
    setTimeout(() => setItems((x) => x.filter((it) => it.id !== id)), action ? 5000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <View pointerEvents="box-none" style={[k.toastWrap, { top: insets.top + 10 }]}>
        {items.map((it) => (
          <GlassSurface
            key={it.id}
            style={[k.toast, it.kind === 'err' && { borderColor: t.danger }]}
          >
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
    </ToastCtx.Provider>
  );
}

export function usePreStyle() {
  const t = useTheme();
  return {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12,
    color: t.text,
    backgroundColor: t.isDark ? t.cardAlt : t.sunken,
    padding: 8,
    borderRadius: 10,
  } as const;
}

const k = StyleSheet.create({
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '600' },
  iconBtn: { padding: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 13, fontWeight: '600' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { marginTop: 'auto', maxHeight: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: StyleSheet.hairlineWidth },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginTop: 8, marginBottom: 4 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 8, gap: 8 },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  closePill: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  group: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  hairline: { height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  rowGrouped: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowIc: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 15.5, fontWeight: '500', letterSpacing: -0.15 },
  rowSub: { fontSize: 12.5, marginTop: 1, lineHeight: 16 },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 6, paddingHorizontal: 6 },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  toastWrap: { position: 'absolute', left: 14, right: 14, gap: 6, zIndex: 99 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 11 },
  toastText: { flex: 1, fontSize: 14, fontWeight: '500' },
});
