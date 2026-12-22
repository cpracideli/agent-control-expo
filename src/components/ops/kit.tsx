// Peças de UI das telas operacionais (o kit global ui.tsx é compartilhado e não deve ser alterado).
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const haptic = (kind: 'light' | 'medium' | 'select' = 'light') => {
  if (Platform.OS === 'web') return;
  if (kind === 'select') Haptics.selectionAsync().catch(() => {});
  else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

export function confirmAsk(title: string, message = '', okLabel = 'Confirmar', destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.([title, message].filter(Boolean).join('\n\n')) ?? false);
  return new Promise((resolve) => {
    Alert.alert(title, message || undefined, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

// ---------- cores / badges ----------
export type Kind = 'ok' | 'warn' | 'err' | 'muted' | 'info';
export const kindColor = (k: Kind) => (k === 'ok' ? theme.ok : k === 'warn' ? theme.warn : k === 'err' ? theme.danger : k === 'info' ? theme.accent : theme.muted);

export function Badge({ kind = 'muted', children, small }: { kind?: Kind; children: React.ReactNode; small?: boolean }) {
  const c = kindColor(kind);
  return (
    <View style={[k.badge, { borderColor: c + '66', backgroundColor: c + '1f' }, small && { paddingVertical: 0 }]}>
      <Text style={[k.badgeText, { color: c }, small && { fontSize: 10.5 }]} numberOfLines={1}>{children}</Text>
    </View>
  );
}

export function IconBtn({ icon, onPress, label, size = 20, color = theme.text, disabled, style, bg }: { icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; disabled?: boolean; style?: ViewStyle; bg?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [k.iconBtn, bg ? { backgroundColor: bg } : null, { opacity: disabled ? 0.4 : pressed ? 0.55 : 1 }, style]}>
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [k.chip, on && k.chipOn, { opacity: pressed ? 0.7 : 1 }]}>
      {icon ? <Ionicons name={icon} size={13} color={on ? theme.accentText : theme.muted} /> : null}
      <Text style={[k.chipText, on && { color: theme.accentText }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function SmallBtn({ label, onPress, icon, variant = 'ghost', disabled, busy, block }: { label?: string; onPress: () => void; icon?: IconName; variant?: 'primary' | 'ghost' | 'danger' | 'warn'; disabled?: boolean; busy?: boolean; block?: boolean }) {
  const bg = variant === 'primary' ? theme.accent : variant === 'danger' ? theme.danger : variant === 'warn' ? theme.warn : theme.cardAlt;
  const fg = variant === 'ghost' ? theme.text : theme.accentText;
  return (
    <Pressable disabled={disabled || busy} onPress={onPress} style={({ pressed }) => [k.small, block && { alignSelf: 'stretch', justifyContent: 'center' }, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      {label ? <Text style={{ color: fg, fontWeight: '700', fontSize: 13 }}>{label}</Text> : null}
    </Pressable>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={k.label}>{children}</Text>;
}

// Cartão de seção com cabeçalho (ícone, título, contagem e ações).
export function Section({ icon, title, count, countKind, live, right, children, style }: { icon?: IconName; title: string; count?: number | string; countKind?: Kind; live?: string; right?: React.ReactNode; children?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[k.section, style]}>
      <View style={k.sectionHead}>
        {icon ? <Ionicons name={icon} size={17} color={theme.accent} /> : null}
        <Text style={k.sectionTitle} numberOfLines={1}>{title}</Text>
        {live ? <View style={k.live}><View style={k.liveDot} /><Text style={{ color: theme.ok, fontSize: 11.5, fontWeight: '700' }}>{live}</Text></View>
          : count !== undefined ? <Badge kind={countKind || 'muted'}>{String(count)}</Badge> : null}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      {children}
    </View>
  );
}

export function Empty({ icon = 'checkmark-circle-outline', tone = 'ok', title, text, children }: { icon?: IconName; tone?: Kind; title: string; text?: string; children?: React.ReactNode }) {
  const c = kindColor(tone);
  return (
    <View style={k.empty}>
      <View style={[k.emptyIc, { backgroundColor: c + '22' }]}><Ionicons name={icon} size={20} color={c} /></View>
      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>{title}</Text>
      {text ? <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>{text}</Text> : null}
      {children}
    </View>
  );
}

export function Skeleton({ rows = 2, height = 56 }: { rows?: number; height?: number }) {
  return (
    <View style={{ gap: 8 }}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ height, borderRadius: 14, backgroundColor: theme.cardAlt, opacity: 0.55 }} />)}
    </View>
  );
}

export function ErrorLine({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <View style={k.errBox}>
      <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
      <Text style={{ color: theme.danger, flex: 1, fontSize: 13 }}>{error}</Text>
      {onRetry ? <Pressable onPress={onRetry} hitSlop={8}><Text style={{ color: theme.accent, fontWeight: '700' }}>Tentar de novo</Text></Pressable> : null}
    </View>
  );
}

// Tela rolável com pull-to-refresh.
export function Page({ children, onRefresh, refreshing = false, bottomInset = 24 }: { children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean; bottomInset?: number }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: bottomInset + 24 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} /> : undefined}>
      {children}
    </ScrollView>
  );
}

// Folha inferior com safe area e teclado.
export function Sheet({ visible, title, onClose, children, full = false, right }: { visible: boolean; title?: string; onClose: () => void; children: React.ReactNode; full?: boolean; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={k.scrim} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={[k.sheet, { paddingBottom: Math.max(insets.bottom, 12) }, full && { height: '90%' }]}>
          <View style={k.grabber} />
          {(title || right) ? (
            <View style={k.sheetHead}>
              <Text style={k.sheetTitle} numberOfLines={1}>{title}</Text>
              {right}
              <IconBtn icon="close" label="Fechar" onPress={onClose} />
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 10 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function MenuRow({ icon, label, sub, onPress, danger, right, disabled, on }: { icon?: IconName; label: string; sub?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode; disabled?: boolean; on?: boolean }) {
  return (
    <Pressable disabled={disabled || !onPress} onPress={onPress} style={({ pressed }) => [k.row, on && { borderColor: theme.accent }, { opacity: disabled ? 0.45 : pressed ? 0.65 : 1 }]}>
      {icon ? <View style={k.rowIc}><Ionicons name={icon} size={18} color={danger ? theme.danger : theme.accent} /></View> : null}
      <View style={{ flex: 1 }}>
        <Text style={[k.rowLabel, { color: danger ? theme.danger : theme.text }]} numberOfLines={2}>{label}</Text>
        {sub ? <Text style={k.rowSub} numberOfLines={3}>{sub}</Text> : null}
      </View>
      {right}
      {on ? <Ionicons name="checkmark" size={18} color={theme.accent} /> : null}
    </Pressable>
  );
}

// ---------- toast ----------
type ToastItem = { id: number; text: string; kind: 'ok' | 'err'; action?: { label: string; onPress: () => void } };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err', action?: ToastItem['action']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const insets = useSafeAreaInsets();
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok', action?: ToastItem['action']) => {
    const id = ++n.current;
    setItems((x) => [...x.slice(-2), { id, text, kind, action }]);
    if (kind === 'err') haptic('medium');
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), action ? 5000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      <View style={{ flex: 1 }}>
        {children}
        <View pointerEvents="box-none" style={[k.toastWrap, { top: insets.top + 8 }]}>
          {items.map((t) => (
            <View key={t.id} style={[k.toast, t.kind === 'err' && { borderColor: theme.danger }]}>
              <Ionicons name={t.kind === 'err' ? 'alert-circle' : 'checkmark-circle'} size={18} color={t.kind === 'err' ? theme.danger : theme.ok} />
              <Text style={k.toastText}>{t.text}</Text>
              {t.action ? <Pressable onPress={() => { t.action!.onPress(); setItems((x) => x.filter((y) => y.id !== t.id)); }}><Text style={{ color: theme.accent, fontWeight: '700' }}>{t.action.label}</Text></Pressable> : null}
            </View>
          ))}
        </View>
      </View>
    </ToastCtx.Provider>
  );
}

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const kitStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  muted: { color: theme.muted, fontSize: 12.5 },
  text: { color: theme.text, fontSize: 15 },
  card: { backgroundColor: theme.card, borderRadius: 16, padding: 12, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  pre: { fontFamily: mono, fontSize: 12, color: theme.text, backgroundColor: '#0a0f1d', padding: 8, borderRadius: 8 },
  input: { backgroundColor: theme.cardAlt, color: theme.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
});

const k = StyleSheet.create({
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  iconBtn: { padding: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.cardAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  chipOn: { backgroundColor: theme.accent, borderColor: theme.accent },
  chipText: { color: theme.text, fontSize: 13, fontWeight: '600' },
  small: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, alignSelf: 'flex-start' },
  label: { color: theme.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  section: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.ok },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 14 },
  emptyIc: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  errBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: theme.danger + '1a', borderWidth: 1, borderColor: theme.danger + '55' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { marginTop: 'auto', maxHeight: '92%', backgroundColor: theme.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: theme.border, marginTop: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  sheetTitle: { flex: 1, color: theme.text, fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, backgroundColor: theme.cardAlt, borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  rowIc: { width: 30, height: 30, borderRadius: 9, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  rowSub: { color: theme.muted, fontSize: 12, marginTop: 1 },
  toastWrap: { position: 'absolute', left: 12, right: 12, gap: 6, zIndex: 99 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: theme.border, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 10, elevation: 6 },
  toastText: { color: theme.text, flex: 1, fontSize: 14 },
});
