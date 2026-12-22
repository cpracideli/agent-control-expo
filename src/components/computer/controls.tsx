// Controles do Computador: zoom/modo de ponteiro, teclado remoto, lista do Cofre e status da transmissão.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { kitStyles, type IconName } from '@/components/ops/kit';
import { secretMatchesDomain, type PointerMode, type Secret, type Zoom } from '@/lib/computer/api';

// ---------- botão segmentado ----------
export function SegBtn({ icon, label, on, warn, disabled, onPress, a11y }: { icon?: IconName; label?: string; on?: boolean; warn?: boolean; disabled?: boolean; onPress: () => void; a11y?: string }) {
  const bg = on ? (warn ? theme.warn : theme.accent) : 'transparent';
  const fg = on ? theme.accentText : theme.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y || label} accessibilityState={{ selected: !!on, disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [s.seg, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.65 : 1 }]}>
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      {label ? <Text style={[s.segText, { color: fg }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function ZoomPointerControls({ zoom, pointerMode, human, onZoom, onPointerMode, compact = false }: { zoom: Zoom; pointerMode: PointerMode; human: boolean; onZoom: (a: 'fit' | '100' | 'in' | 'out') => void; onPointerMode: (m: PointerMode) => void; compact?: boolean }) {
  const isFit = zoom.mode === 'fit';
  const pct = Math.round((zoom.scale || 1) * 100);
  const canOut = !isFit && (zoom.scale || 1) > (zoom.min || 0.25) + 0.01;
  const canIn = (zoom.scale || 1) < (zoom.max || 4) - 0.01;
  return (
    <View style={s.zpBar}>
      <View style={s.segGroup} accessibilityLabel="Modo de interação no canvas">
        <SegBtn icon="finger-print-outline" label="Toque" on={pointerMode === 'touch'} disabled={!human} onPress={() => onPointerMode('touch')} a11y="Modo Toque" />
        <SegBtn icon="move-outline" label="Pan" on={pointerMode === 'pan'} onPress={() => onPointerMode('pan')} a11y="Modo Pan" />
        <SegBtn icon="ellipsis-horizontal-circle-outline" label={compact ? 'Dir.' : 'Clique dir.'} on={pointerMode === 'right'} warn disabled={!human} onPress={() => onPointerMode(pointerMode === 'right' ? 'touch' : 'right')} a11y="Clique direito" />
      </View>
      <View style={s.segGroup} accessibilityLabel="Zoom do canvas">
        <SegBtn icon="remove" disabled={!canOut} onPress={() => onZoom('out')} a11y="Diminuir zoom" />
        <SegBtn label={isFit ? '100%' : `${pct}%`} on={!isFit && Math.abs((zoom.scale || 1) - 1) < 0.04} onPress={() => onZoom('100')} a11y="Escala real 100%" />
        <SegBtn icon="add" disabled={!canIn} onPress={() => onZoom('in')} a11y="Aumentar zoom" />
        <SegBtn icon="scan-outline" label="Ajustar" on={isFit} onPress={() => onZoom('fit')} a11y="Ajustar à tela" />
      </View>
    </View>
  );
}

// ---------- teclado remoto ----------
const SPECIAL_KEYS: { key: string; label: string; icon?: IconName }[] = [
  { key: 'Escape', label: 'Esc' },
  { key: 'Tab', label: 'Tab' },
  { key: 'Enter', label: 'Enter', icon: 'return-down-back' },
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

export function RemoteKeyboardBar({ onSendText, onSendKey, onSendCombo, onPasteClipboard, onSendClipboardText, feedback, onClose, floating = false }: {
  onSendText: (t: string) => void; onSendKey: (k: string) => void; onSendCombo: (c: string) => void;
  onPasteClipboard: () => Promise<boolean>; onSendClipboardText: (t: string) => boolean; feedback: string; onClose: () => void; floating?: boolean;
}) {
  const [txt, setTxt] = useState('');
  const [pasteBox, setPasteBox] = useState(false);
  const [pasteTxt, setPasteTxt] = useState('');
  const pasteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const submitText = () => { if (!txt) return; onSendText(txt); setTxt(''); };
  const handlePaste = async () => {
    const ok = await onPasteClipboard();
    if (!ok) { setPasteBox(true); setTimeout(() => pasteRef.current?.focus(), 40); }
  };
  const submitManual = () => { if (!pasteTxt) return; onSendClipboardText(pasteTxt); setPasteTxt(''); setPasteBox(false); };

  return (
    <View style={[s.kbd, floating && s.kbdFloating]}>
      <View style={kitStyles.row}>
        <View style={s.kbdInputWrap}>
          <Ionicons name="keypad-outline" size={15} color={theme.muted} />
          <TextInput value={txt} onChangeText={setTxt} placeholder="Digitar no navegador remoto… (Enter envia)" placeholderTextColor={theme.muted}
            style={s.kbdInput} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="send" blurOnSubmit={false}
            onSubmitEditing={submitText} accessibilityLabel="Digitar texto remoto" />
          <Pressable onPress={submitText} disabled={!txt} style={[s.kbdSend, !txt && { opacity: 0.4 }]} accessibilityLabel="Enviar">
            <Ionicons name="send" size={13} color={theme.accentText} />
          </Pressable>
        </View>
        <Pressable onPress={handlePaste} style={s.kbdBtn} accessibilityLabel="Colar área de transferência no navegador remoto">
          <Ionicons name="clipboard-outline" size={15} color={theme.text} />
          <Text style={s.kbdBtnText}>Colar</Text>
        </Pressable>
        <Pressable onPress={onClose} hitSlop={8} style={s.kbdIcon} accessibilityLabel="Fechar teclado remoto">
          <Ionicons name="close" size={17} color={theme.text} />
        </Pressable>
      </View>
      {pasteBox ? (
        <View style={kitStyles.row}>
          <TextInput ref={pasteRef} value={pasteTxt} onChangeText={setPasteTxt} placeholder="Cole o texto aqui e toque em Colar na tela…" placeholderTextColor={theme.muted}
            style={[kitStyles.input, { flex: 1, paddingVertical: 8, fontSize: 14 }]} multiline accessibilityLabel="Texto para colar na área de transferência remota" />
          <Pressable onPress={submitManual} disabled={!pasteTxt} style={[s.kbdBtn, { backgroundColor: theme.accent }, !pasteTxt && { opacity: 0.45 }]}>
            <Text style={[s.kbdBtnText, { color: theme.accentText }]}>Colar na tela</Text>
          </Pressable>
          <Pressable onPress={() => setPasteBox(false)} hitSlop={8} style={s.kbdIcon} accessibilityLabel="Cancelar colagem">
            <Ionicons name="close" size={15} color={theme.text} />
          </Pressable>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.keys}>
        {SPECIAL_KEYS.map(({ key, label, icon }) => (
          <Pressable key={key} onPress={() => onSendKey(key)} style={({ pressed }) => [s.key, pressed && { opacity: 0.6 }]} accessibilityLabel={KEY_A11Y[key] || label}>
            {icon ? <Ionicons name={icon} size={13} color={theme.text} /> : null}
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
    </View>
  );
}

// ---------- lista do Cofre (preenchimento cego) ----------
export function VaultList({ secrets, currentDomain, busy, onFill }: { secrets: Secret[]; currentDomain: string; busy: string; onFill: (s: Secret, sug: boolean) => void }) {
  const [q, setQ] = useState('');
  const norm = q.trim().toLowerCase();
  const filtered = secrets.filter((x) => !norm || [x.label, x.name, x.domain, x.username].filter(Boolean).join(' ').toLowerCase().includes(norm));
  const suggested = currentDomain ? filtered.filter((x) => secretMatchesDomain(x, currentDomain)) : [];
  const rest = filtered.filter((x) => !suggested.includes(x));
  const item = (x: Secret, sug: boolean) => (
    <Pressable key={x.name} disabled={busy === 'fill'} onPress={() => onFill(x, sug)} style={({ pressed }) => [s.vItem, sug && { borderColor: theme.accent + '88' }, { opacity: busy === 'fill' ? 0.5 : pressed ? 0.65 : 1 }]}>
      <Ionicons name="key-outline" size={16} color={sug ? theme.accent : theme.muted} />
      <View style={{ flex: 1 }}>
        <View style={kitStyles.row}>
          <Text style={s.vTitle} numberOfLines={1}>{x.label || x.name}</Text>
          {x.hasTotp ? <Text style={s.mini}>+2FA</Text> : null}
        </View>
        {(x.domain || x.username) ? <Text style={kitStyles.muted} numberOfLines={1}>{x.domain || x.username}</Text> : null}
      </View>
      {sug ? <Text style={s.fillTag}>Preencher</Text> : <Ionicons name="chevron-forward" size={15} color={theme.muted} />}
    </Pressable>
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={s.search}>
        <Ionicons name="search" size={15} color={theme.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Buscar no Cofre…" placeholderTextColor={theme.muted} style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 9 }} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Buscar no Cofre" />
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
      {!filtered.length ? <Text style={kitStyles.muted}>{secrets.length ? 'Nenhuma credencial encontrada.' : 'Nenhuma credencial de login cadastrada no Cofre.'}</Text> : null}
      <View style={s.vFoot}>
        <Ionicons name="shield-checkmark-outline" size={15} color={theme.ok} />
        <Text style={[kitStyles.muted, { flex: 1 }]}>Preenchimento cego: a senha vai direto para o navegador, sem passar pelo bot nem aparecer na tela.</Text>
      </View>
    </View>
  );
}

// ---------- pílula de status ----------
export function Dot({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />;
}

export function StreamPill({ kind, label }: { kind: 'ok' | 'muted' | 'warn' | 'err'; label: string }) {
  const c = kind === 'ok' ? theme.ok : kind === 'warn' || kind === 'muted' ? theme.warn : theme.danger;
  return (
    <View style={[s.pillWrap, { borderColor: c + '55', backgroundColor: c + '1a' }]} accessibilityRole="text">
      <Dot color={c} />
      <Text style={{ color: kind === 'muted' ? theme.muted : c, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{label}</Text>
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

const s = StyleSheet.create({
  zpBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  segGroup: { flexDirection: 'row', backgroundColor: theme.cardAlt, borderRadius: 10, padding: 2, gap: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, minWidth: 30, justifyContent: 'center' },
  segText: { fontSize: 12, fontWeight: '700' },
  kbd: { backgroundColor: theme.card, borderRadius: 14, padding: 8, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  kbdFloating: { backgroundColor: 'rgba(21,27,46,0.97)', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
  kbdInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.cardAlt, borderRadius: 10, paddingLeft: 10, paddingRight: 4 },
  kbdInput: { flex: 1, color: theme.text, fontSize: 15, paddingVertical: 8 },
  kbdSend: { backgroundColor: theme.accent, borderRadius: 8, padding: 7 },
  kbdBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.cardAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 },
  kbdBtnText: { color: theme.text, fontWeight: '700', fontSize: 13 },
  kbdIcon: { padding: 6 },
  keys: { gap: 6, alignItems: 'center', paddingRight: 6 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.cardAlt, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  keyCombo: { backgroundColor: theme.bg },
  keyText: { color: theme.text, fontSize: 13, fontWeight: '600' },
  keySep: { width: 1, height: 20, backgroundColor: theme.border, marginHorizontal: 2 },
  kbdFb: { color: theme.accent, fontSize: 12, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: 12, paddingHorizontal: 12 },
  grpLbl: { color: theme.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  vItem: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.cardAlt, borderRadius: 12, padding: 11, borderWidth: 1, borderColor: 'transparent' },
  vTitle: { color: theme.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  mini: { color: theme.ok, fontSize: 10.5, fontWeight: '800', borderWidth: 1, borderColor: theme.ok + '66', borderRadius: 6, paddingHorizontal: 4 },
  fillTag: { color: theme.accentText, backgroundColor: theme.accent, fontSize: 12, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  vFoot: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingTop: 4 },
  pillWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, flexShrink: 1 },
});
