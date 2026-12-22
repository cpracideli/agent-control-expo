// Controles do Computador: zoom/modo de ponteiro, teclado remoto, lista do Cofre e status da transmissão.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { iconToSf, kitStyles, useOpsStyles, type IconName } from '@/components/ops/kit';
import { secretMatchesDomain, type PointerMode, type Secret, type Zoom } from '@/lib/computer/api';

// ---------- botão segmentado ----------
export function SegBtn({
  icon,
  sf,
  label,
  on,
  warn,
  disabled,
  onPress,
  a11y,
}: {
  icon?: IconName;
  sf?: SFSymbol;
  label?: string;
  on?: boolean;
  warn?: boolean;
  disabled?: boolean;
  onPress: () => void;
  a11y?: string;
}) {
  const t = useTheme();
  const bg = on ? (warn ? t.warn : t.accent) : 'transparent';
  const fg = on ? t.accentText : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      hitSlop={4}
      style={({ pressed }) => [
        base.seg,
        { backgroundColor: bg, opacity: disabled ? 0.38 : pressed ? 0.7 : 1 },
      ]}
    >
      {icon ? <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={13} color={fg} weight="semibold" /> : null}
      {label ? <Text style={[base.segText, { color: fg }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function ZoomPointerControls({
  zoom,
  pointerMode,
  human,
  onZoom,
  onPointerMode,
  compact = false,
}: {
  zoom: Zoom;
  pointerMode: PointerMode;
  human: boolean;
  onZoom: (a: 'fit' | '100' | 'in' | 'out') => void;
  onPointerMode: (m: PointerMode) => void;
  compact?: boolean;
}) {
  const t = useTheme();
  const s = useMemo(() => makeStyles(t), [t]);
  const isFit = zoom.mode === 'fit';
  const pct = Math.round((zoom.scale || 1) * 100);
  const canOut = !isFit && (zoom.scale || 1) > (zoom.min || 0.25) + 0.01;
  const canIn = (zoom.scale || 1) < (zoom.max || 4) - 0.01;
  return (
    <View style={base.zpBar}>
      <GlassSurface style={s.segGroup} accessibilityLabel="Modo de interação no canvas">
        <SegBtn icon="finger-print-outline" sf="hand.tap" label="Toque" on={pointerMode === 'touch'} disabled={!human} onPress={() => onPointerMode('touch')} a11y="Modo Toque" />
        <SegBtn icon="move-outline" sf="hand.draw" label="Pan" on={pointerMode === 'pan'} onPress={() => onPointerMode('pan')} a11y="Modo Pan" />
        <SegBtn icon="ellipsis-horizontal-circle-outline" sf="contextualmenu.and.cursorarrow" label={compact ? 'Dir.' : 'Clique dir.'} on={pointerMode === 'right'} warn disabled={!human} onPress={() => onPointerMode(pointerMode === 'right' ? 'touch' : 'right')} a11y="Clique direito" />
      </GlassSurface>
      <GlassSurface style={s.segGroup} accessibilityLabel="Zoom do canvas">
        <SegBtn icon="remove" sf="minus" disabled={!canOut} onPress={() => onZoom('out')} a11y="Diminuir zoom" />
        <SegBtn label={isFit ? '100%' : `${pct}%`} on={!isFit && Math.abs((zoom.scale || 1) - 1) < 0.04} onPress={() => onZoom('100')} a11y="Escala real 100%" />
        <SegBtn icon="add" sf="plus" disabled={!canIn} onPress={() => onZoom('in')} a11y="Aumentar zoom" />
        <SegBtn icon="scan-outline" sf="arrow.up.left.and.arrow.down.right" label="Ajustar" on={isFit} onPress={() => onZoom('fit')} a11y="Ajustar à tela" />
      </GlassSurface>
    </View>
  );
}

// ---------- teclado remoto ----------
const SPECIAL_KEYS: { key: string; label: string; icon?: IconName; sf?: SFSymbol }[] = [
  { key: 'Escape', label: 'Esc' },
  { key: 'Tab', label: 'Tab' },
  { key: 'Enter', label: 'Enter', icon: 'return-down-back', sf: 'return' },
  { key: 'Backspace', label: '⌫' },
  { key: 'ArrowUp', label: '↑' },
  { key: 'ArrowDown', label: '↓' },
  { key: 'ArrowLeft', label: '←' },
  { key: 'ArrowRight', label: '→' },
];
const SHORTCUT_KEYS = [
  { combo: 'ctrl+a', label: '⌘/Ctrl+A' },
  { combo: 'ctrl+c', label: '⌘/Ctrl+C' },
  { combo: 'ctrl+v', label: '⌘/Ctrl+V' },
];
const KEY_A11Y: Record<string, string> = { Backspace: 'Backspace', ArrowUp: 'Seta para cima', ArrowDown: 'Seta para baixo', ArrowLeft: 'Seta para esquerda', ArrowRight: 'Seta para direita' };

export function RemoteKeyboardBar({
  onSendText,
  onSendKey,
  onSendCombo,
  onPasteClipboard,
  onSendClipboardText,
  feedback,
  onClose,
  floating = false,
}: {
  onSendText: (t: string) => void;
  onSendKey: (k: string) => void;
  onSendCombo: (c: string) => void;
  onPasteClipboard: () => Promise<boolean>;
  onSendClipboardText: (t: string) => boolean;
  feedback: string;
  onClose: () => void;
  floating?: boolean;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemo(() => makeStyles(t), [t]);
  const [txt, setTxt] = useState('');
  const [pasteBox, setPasteBox] = useState(false);
  const [pasteTxt, setPasteTxt] = useState('');
  const pasteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const submitText = () => { if (!txt) return; haptic.light(); onSendText(txt); setTxt(''); };
  const handlePaste = async () => {
    haptic.light();
    const ok = await onPasteClipboard();
    if (!ok) { setPasteBox(true); setTimeout(() => pasteRef.current?.focus(), 40); }
  };
  const submitManual = () => { if (!pasteTxt) return; haptic.light(); onSendClipboardText(pasteTxt); setPasteTxt(''); setPasteBox(false); };

  const content = (
    <>
      <View style={kitStyles.row}>
        <View style={s.kbdInputWrap}>
          <NativeIcon sf="keyboard" fallback="keypad-outline" size={15} color={t.muted} />
          <TextInput
            value={txt}
            onChangeText={setTxt}
            placeholder="Digitar no navegador remoto… (Enter envia)"
            placeholderTextColor={t.muted}
            style={s.kbdInput}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="send"
            blurOnSubmit={false}
            onSubmitEditing={submitText}
            accessibilityLabel="Digitar texto remoto"
          />
          <Pressable onPress={submitText} disabled={!txt} style={[s.kbdSend, !txt && { opacity: 0.4 }]} accessibilityLabel="Enviar">
            <NativeIcon sf="paperplane.fill" fallback="send" size={13} color={t.accentText} />
          </Pressable>
        </View>
        <Pressable onPress={handlePaste} style={s.kbdBtn} accessibilityLabel="Colar área de transferência no navegador remoto">
          <NativeIcon sf="doc.on.clipboard" fallback="clipboard-outline" size={14} color={t.text} />
          <Text style={s.kbdBtnText}>Colar</Text>
        </Pressable>
        <Pressable onPress={() => { haptic.light(); onClose(); }} hitSlop={8} style={s.kbdIcon} accessibilityLabel="Fechar teclado remoto">
          <NativeIcon sf="xmark" fallback="close" size={16} color={t.text} weight="semibold" />
        </Pressable>
      </View>
      {pasteBox ? (
        <View style={kitStyles.row}>
          <TextInput
            ref={pasteRef}
            value={pasteTxt}
            onChangeText={setPasteTxt}
            placeholder="Cole o texto aqui e toque em Colar na tela…"
            placeholderTextColor={t.muted}
            style={[ops.input, { flex: 1, paddingVertical: 8, fontSize: 14 }]}
            multiline
            accessibilityLabel="Texto para colar na área de transferência remota"
          />
          <Pressable onPress={submitManual} disabled={!pasteTxt} style={[s.kbdBtn, { backgroundColor: t.accent }, !pasteTxt && { opacity: 0.45 }]}>
            <Text style={[s.kbdBtnText, { color: t.accentText }]}>Colar na tela</Text>
          </Pressable>
          <Pressable onPress={() => setPasteBox(false)} hitSlop={8} style={s.kbdIcon} accessibilityLabel="Cancelar colagem">
            <NativeIcon sf="xmark" fallback="close" size={15} color={t.text} />
          </Pressable>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={base.keys}>
        {SPECIAL_KEYS.map(({ key, label, icon, sf }) => (
          <Pressable key={key} onPress={() => onSendKey(key)} style={({ pressed }) => [s.key, pressed && { opacity: 0.6 }]} accessibilityLabel={KEY_A11Y[key] || label}>
            {icon ? <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={13} color={t.text} /> : null}
            <Text style={s.keyText}>{label}</Text>
          </Pressable>
        ))}
        <View style={s.keySep} />
        {SHORTCUT_KEYS.map(({ combo, label }) => (
          <Pressable key={combo} onPress={() => onSendCombo(combo)} style={({ pressed }) => [s.key, s.keyCombo, pressed && { opacity: 0.6 }]}>
            <Text style={s.keyText}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {feedback ? <Text style={s.kbdFb} accessibilityLiveRegion="polite">{feedback}</Text> : null}
    </>
  );

  if (floating) {
    return <GlassSurface style={[s.kbd, s.kbdFloating]}>{content}</GlassSurface>;
  }
  return <View style={s.kbd}>{content}</View>;
}

// ---------- lista do Cofre (preenchimento cego) ----------
export function VaultList({
  secrets,
  currentDomain,
  busy,
  onFill,
}: {
  secrets: Secret[];
  currentDomain: string;
  busy: string;
  onFill: (s: Secret, sug: boolean) => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemo(() => makeStyles(t), [t]);
  const [q, setQ] = useState('');
  const norm = q.trim().toLowerCase();
  const filtered = secrets.filter((x) => !norm || [x.label, x.name, x.domain, x.username].filter(Boolean).join(' ').toLowerCase().includes(norm));
  const suggested = currentDomain ? filtered.filter((x) => secretMatchesDomain(x, currentDomain)) : [];
  const rest = filtered.filter((x) => !suggested.includes(x));

  const item = (x: Secret, sug: boolean) => (
    <Pressable
      key={x.name}
      disabled={busy === 'fill'}
      onPress={() => { haptic.light(); onFill(x, sug); }}
      style={({ pressed }) => [
        s.vItem,
        sug && { borderColor: t.accent + '88' },
        { opacity: busy === 'fill' ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[s.vIc, { backgroundColor: (sug ? t.accent : t.muted) + '1c' }]}>
        <NativeIcon sf="key.fill" fallback="key-outline" size={15} color={sug ? t.accent : t.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={kitStyles.row}>
          <Text style={s.vTitle} numberOfLines={1}>{x.label || x.name}</Text>
          {x.hasTotp ? <Text style={s.mini}>+2FA</Text> : null}
        </View>
        {(x.domain || x.username) ? <Text style={ops.muted} numberOfLines={1}>{x.domain || x.username}</Text> : null}
      </View>
      {sug ? (
        <Text style={s.fillTag}>Preencher</Text>
      ) : (
        <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
      )}
    </Pressable>
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={s.search}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={15} color={t.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Buscar no Cofre…"
          placeholderTextColor={t.muted}
          style={{ flex: 1, color: t.text, fontSize: 15, paddingVertical: 10 }}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Buscar no Cofre"
        />
      </View>
      {suggested.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={s.grpLbl}>Sugerido para {currentDomain}</Text>
          {suggested.map((x) => item(x, true))}
        </View>
      ) : null}
      {rest.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={s.grpLbl}>{suggested.length ? 'Outras credenciais' : 'Credenciais de login'}</Text>
          {rest.map((x) => item(x, false))}
        </View>
      ) : null}
      {!filtered.length ? (
        <Text style={ops.muted}>
          {secrets.length ? 'Nenhuma credencial encontrada.' : 'Nenhuma credencial de login cadastrada no Cofre.'}
        </Text>
      ) : null}
      <View style={s.vFoot}>
        <NativeIcon sf="checkmark.shield.fill" fallback="shield-checkmark-outline" size={15} color={t.ok} />
        <Text style={[ops.muted, { flex: 1 }]}>
          Preenchimento cego: a senha vai direto para o navegador, sem passar pelo bot nem aparecer na tela.
        </Text>
      </View>
    </View>
  );
}

// ---------- pílula de status ----------
export function Dot({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />;
}

export function StreamPill({ kind, label }: { kind: 'ok' | 'muted' | 'warn' | 'err'; label: string }) {
  const t = useTheme();
  const c = kind === 'ok' ? t.ok : kind === 'warn' || kind === 'muted' ? t.warn : t.danger;
  return (
    <View style={[base.pillWrap, { borderColor: c + '55', backgroundColor: c + '1a' }]} accessibilityRole="text">
      <Dot color={c} />
      <Text style={{ color: kind === 'muted' ? t.muted : c, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function useFeedback() {
  const [fb, setFb] = useState('');
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const flash = React.useCallback((msg: string) => {
    setFb(msg);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => { t.current = null; setFb(''); }, 2400);
  }, []);
  return [fb, flash] as const;
}

const base = StyleSheet.create({
  zpBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, minWidth: 30, justifyContent: 'center' },
  segText: { fontSize: 12, fontWeight: '600' },
  keys: { gap: 6, alignItems: 'center', paddingRight: 6 },
  pillWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1 },
});

const makeStyles = (t: ThemeColors) =>
  StyleSheet.create({
    segGroup: {
      flexDirection: 'row',
      borderRadius: 999,
      padding: 3,
      gap: 2,
    },
    kbd: {
      backgroundColor: t.card,
      borderRadius: t.radius,
      padding: 10,
      gap: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
    },
    kbdFloating: {
      borderRadius: 22,
      backgroundColor: undefined,
    },
    kbdInputWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: t.sunken,
      borderRadius: 14,
      paddingLeft: 10,
      paddingRight: 4,
    },
    kbdInput: { flex: 1, color: t.text, fontSize: 15, paddingVertical: 8 },
    kbdSend: { backgroundColor: t.accent, borderRadius: 10, padding: 7 },
    kbdBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: t.sunken,
      borderRadius: 14,
      paddingHorizontal: 11,
      paddingVertical: 9,
    },
    kbdBtnText: { color: t.text, fontWeight: '600', fontSize: 13 },
    kbdIcon: { padding: 6 },
    key: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: t.sunken,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
    },
    keyCombo: { backgroundColor: t.card },
    keyText: { color: t.text, fontSize: 13, fontWeight: '600' },
    keySep: { width: StyleSheet.hairlineWidth, height: 20, backgroundColor: t.sep, marginHorizontal: 2 },
    kbdFb: { color: t.accent, fontSize: 12, fontWeight: '600' },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: t.sunken,
      borderRadius: 14,
      paddingHorizontal: 12,
    },
    grpLbl: { color: t.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: 4 },
    vItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: t.card,
      borderRadius: 16,
      padding: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
    },
    vIc: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    vTitle: { color: t.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
    mini: { color: t.ok, fontSize: 10.5, fontWeight: '700', borderWidth: StyleSheet.hairlineWidth, borderColor: t.ok + '66', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
    fillTag: { color: t.accentText, backgroundColor: t.accent, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
    vFoot: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingTop: 4 },
  });
