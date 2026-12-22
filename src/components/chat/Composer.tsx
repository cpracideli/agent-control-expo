// Composer do chat: texto multilinha, anexos (galeria, câmera, arquivos), nota de voz estilo WhatsApp
// (segure para gravar, solte para enviar, deslize ← para descartar, ↑ para travar; toque rápido trava),
// autocomplete de @bot e /skill, pílula de modelo e botão parar.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { theme } from '@/constants/theme';
import type { Bot } from '@/lib/chat/bridge';
import { MAX_FILE, fmtClock, fmtSize, stopAudio } from '@/lib/chat/media';
import { IconBtn, haptic, useToast } from './kit';
import { BotAvatar } from './parts';

export type PendingFile = { key: string; uri: string; name: string; type: string; size: number; preview?: string };
export type VoiceClip = { uri: string; type: string; name: string };
export type ComposerHandle = { focus: () => void };

type Props = {
  text: string; setText: (t: string | ((p: string) => string)) => void;
  files: PendingFile[]; setFiles: (f: PendingFile[] | ((p: PendingFile[]) => PendingFile[])) => void;
  onSend: () => void; onSendVoice: (v: VoiceClip) => void; onStop: () => void;
  sending: boolean; running: boolean; disabled?: boolean;
  bots: Bot[]; skills: any[];
  model: { name: string; effort: string } | null; autoOn: boolean; onModel: () => void; limited: boolean;
  placeholder?: string;
};

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(p, ref) {
  const toast = useToast();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }));
  const [attachOpen, setAttachOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // ---------- autocomplete ----------
  const mentionQ = useMemo(() => {
    if (p.bots.length <= 1) return null;
    const m = p.text.match(/(?:^|\s)@([\p{L}\p{N}_-]*)$/u);
    return m ? m[1].toLowerCase() : null;
  }, [p.text, p.bots.length]);
  const mentionItems = useMemo(() => {
    if (mentionQ === null) return [];
    const all = [{ id: 'todos', name: '@todos', emoji: '👥', description: 'Chama todos os bots do grupo, um por vez' } as Bot, ...p.bots];
    return all.filter((x) => !mentionQ || x.id.toLowerCase().includes(mentionQ) || x.name.toLowerCase().includes(mentionQ)).slice(0, 6);
  }, [mentionQ, p.bots]);
  const skillQ = useMemo(() => { const m = p.text.match(/^\/([a-zA-Z0-9_-]*)$/); return m ? m[1].toLowerCase() : null; }, [p.text]);
  const skillItems = useMemo(() => (skillQ === null ? [] : (p.skills || []).filter((s) => !skillQ || s.slug.toLowerCase().includes(skillQ) || (s.name || '').toLowerCase().includes(skillQ)).slice(0, 6)), [skillQ, p.skills]);
  const acOpen = (mentionItems.length > 0 || skillItems.length > 0) && dismissed !== p.text;

  // ---------- anexos ----------
  const addAssets = (list: { uri: string; name?: string | null; mimeType?: string | null; size?: number | null }[]) => {
    const add: PendingFile[] = [];
    for (const a of list) {
      const size = a.size || 0;
      const name = a.name || a.uri.split('/').pop() || 'arquivo';
      if (size > MAX_FILE) { toast(name + ' passa de 25 MB', 'err'); continue; }
      const type = a.mimeType || 'application/octet-stream';
      add.push({ key: Math.random().toString(36).slice(2), uri: a.uri, name, type, size, preview: type.startsWith('image/') ? a.uri : undefined });
    }
    p.setFiles((x) => [...x, ...add].slice(0, 10));
  };
  const pickImages = async () => {
    setAttachOpen(false);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, quality: 0.85, selectionLimit: 10 });
    if (!r.canceled) addAssets(r.assets.map((a) => ({ uri: a.uri, name: a.fileName, mimeType: a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'), size: a.fileSize })));
  };
  const takePhoto = async () => {
    setAttachOpen(false);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { toast('Permita o acesso à câmera nas configurações', 'err'); return; }
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.85 });
    if (!r.canceled) addAssets(r.assets.map((a) => ({ uri: a.uri, name: a.fileName || 'foto-' + Date.now() + (a.type === 'video' ? '.mp4' : '.jpg'), mimeType: a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'), size: a.fileSize })));
  };
  const pickDocs = async () => {
    setAttachOpen(false);
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (!r.canceled) addAssets(r.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size })));
  };

  // ---------- gravação ----------
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [rec, setRec] = useState<null | { locked: boolean; started: number }>(null);
  const holdX = useRef(new Animated.Value(0)).current;
  const recRef = useRef(rec); recRef.current = rec;
  const startedAt = useRef(0);
  const ready = useRef(false);
  const ended = useRef<null | 'send' | 'cancel' | 'lock'>(null);

  const startRec = async () => {
    stopAudio();
    ready.current = false; ended.current = null;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) { toast('Microfone negado: permita nas configurações', 'err'); setRec(null); return false; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
    await recorder.prepareToRecordAsync();
    recorder.record();
    ready.current = true;
    haptic('medium');
    return true;
  };
  const finish = async (how: 'send' | 'cancel') => {
    const wasReady = ready.current;
    ready.current = false;
    setRec(null); holdX.setValue(0);
    if (!wasReady) return;
    try { await recorder.stop(); } catch {}
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (how === 'cancel') { haptic('light'); return; }
    const uri = recorder.uri;
    if (!uri) { toast('Gravação vazia', 'err'); return; }
    const webm = Platform.OS === 'web' && !/\.m4a$/i.test(uri);
    p.onSendVoice({ uri, type: webm ? 'audio/webm' : 'audio/mp4', name: webm ? 'voz.webm' : 'voz.m4a' });
  };
  useEffect(() => () => { if (ready.current) { try { recorder.stop(); } catch {} } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !recRef.current,
    onMoveShouldSetPanResponder: () => Boolean(recRef.current && !recRef.current.locked),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      startedAt.current = Date.now();
      setRec({ locked: false, started: Date.now() });
      startRec().then((ok) => {
        if (!ok) return;
        // soltou antes do microfone abrir (primeiro pedido de permissão): trava em vez de perder
        if (ended.current === 'cancel') finish('cancel');
        else if (ended.current) setRec((r) => (r ? { ...r, locked: true } : r));
      });
    },
    onPanResponderMove: (_e, g) => {
      if (!recRef.current || recRef.current.locked || ended.current) return;
      holdX.setValue(Math.min(0, g.dx));
      if (g.dx < -110) { ended.current = 'cancel'; finish('cancel'); }
      else if (g.dy < -80) { ended.current = 'lock'; haptic('light'); holdX.setValue(0); setRec((r) => (r ? { ...r, locked: true } : r)); }
    },
    onPanResponderRelease: () => {
      if (ended.current) return;
      const quick = Date.now() - startedAt.current < 350;
      if (quick) { ended.current = 'lock'; holdX.setValue(0); setRec((r) => (r ? { ...r, locked: true } : r)); return; }
      ended.current = 'send';
      if (ready.current) finish('send'); else setRec((r) => (r ? { ...r, locked: true } : r));
    },
    onPanResponderTerminate: () => { if (!ended.current) { ended.current = 'lock'; setRec((r) => (r ? { ...r, locked: true } : r)); } },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const empty = !p.text.trim() && !p.files.length;
  const secs = Math.floor((recState.durationMillis || 0) / 1000);

  if (rec?.locked) {
    return (
      <View style={s.wrap}>
        <View style={[s.box, s.recBox]}>
          <View style={s.recDot} />
          <Text style={s.recTime}>{fmtClock(secs)}</Text>
          <Text style={[s.muted, { flex: 1 }]}>Gravando…</Text>
          <IconBtn icon="trash-outline" color={theme.danger} label="Descartar" onPress={() => finish('cancel')} />
          <Pressable onPress={() => finish('send')} style={s.sendBtn} accessibilityLabel="Enviar áudio"><Ionicons name="arrow-up" size={20} color={theme.accentText} /></Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      {acOpen ? (
        <View style={s.pop}>
          {mentionItems.length ? mentionItems.map((it) => (
            <Pressable key={it.id} style={({ pressed }) => [s.popRow, pressed && { backgroundColor: theme.cardAlt }]}
              onPress={() => { p.setText((prev) => prev.replace(/@[\p{L}\p{N}_-]*$/u, it.id === 'todos' ? '@todos ' : '@' + it.id + ' ')); input.current?.focus(); }}>
              {it.id === 'todos' ? <Text style={{ fontSize: 18 }}>👥</Text> : <BotAvatar bot={it} size={22} />}
              <Text style={s.popTitle}>{it.id === 'todos' ? '@todos' : it.name}</Text>
              {it.id !== 'todos' ? <Text style={s.muted}>@{it.id}</Text> : null}
              <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{it.description}</Text>
            </Pressable>
          )) : skillItems.map((sk) => (
            <Pressable key={sk.slug} style={({ pressed }) => [s.popRow, pressed && { backgroundColor: theme.cardAlt }]} onPress={() => { p.setText('/' + sk.slug + ' '); input.current?.focus(); }}>
              <Ionicons name="color-wand-outline" size={16} color={theme.accent} />
              <Text style={s.popTitle}>/{sk.slug}</Text>
              <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{sk.description || sk.name}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setDismissed(p.text)} style={{ alignSelf: 'center', padding: 4 }}><Text style={s.muted}>fechar</Text></Pressable>
        </View>
      ) : null}
      {attachOpen ? (
        <View style={s.attach}>
          <AttachBtn icon="images-outline" label="Galeria" onPress={pickImages} />
          <AttachBtn icon="camera-outline" label="Câmera" onPress={takePhoto} />
          <AttachBtn icon="document-attach-outline" label="Arquivo" onPress={pickDocs} />
        </View>
      ) : null}
      <View style={s.box}>
        {p.files.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
            {p.files.map((f, i) => (
              <View key={f.key} style={s.pf}>
                {f.preview ? <Image source={{ uri: f.preview }} style={s.pfImg} /> : <View style={[s.pfImg, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="document-text-outline" size={20} color={theme.muted} /></View>}
                <View style={{ maxWidth: 110 }}><Text style={{ color: theme.text, fontSize: 12 }} numberOfLines={1}>{f.name}</Text><Text style={s.muted}>{f.size ? fmtSize(f.size) : ''}</Text></View>
                <Pressable hitSlop={8} onPress={() => p.setFiles((x) => x.filter((_, j) => j !== i))} style={s.pfX}><Ionicons name="close" size={12} color={theme.text} /></Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}
        {rec ? (
          <View style={[s.row, { minHeight: 40 }]}>
            <View style={s.recDot} /><Text style={s.recTime}>{fmtClock(secs)}</Text>
            <Animated.View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, transform: [{ translateX: Animated.multiply(holdX, 0.5) }] }}>
              <Ionicons name="chevron-back" size={15} color={theme.muted} /><Text style={s.muted}>deslize para cancelar · ↑ trava</Text>
            </Animated.View>
          </View>
        ) : (
          <TextInput ref={input} value={p.text} onChangeText={(t) => p.setText(t)} placeholder={p.placeholder || 'Mensagem para o agente…'} placeholderTextColor={theme.muted}
            multiline style={s.input} editable={!p.disabled} textAlignVertical="top"
            onKeyPress={(e: any) => { if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) { e.preventDefault?.(); p.onSend(); } }} />
        )}
        <View style={s.row}>
          {!rec ? <IconBtn icon={attachOpen ? 'close' : 'add'} size={22} label="Anexar" onPress={() => setAttachOpen((o) => !o)} bg={theme.cardAlt} /> : null}
          {!rec && p.model ? (
            <Pressable onPress={p.onModel} style={[s.pill, p.limited && { borderColor: theme.danger }]} accessibilityLabel="Modelo">
              {p.autoOn ? <Ionicons name="color-wand-outline" size={13} color={theme.accent} /> : null}
              <Text style={{ color: p.limited ? theme.danger : theme.text, fontSize: 12.5, fontWeight: '600', maxWidth: 170 }} numberOfLines={1}>{p.autoOn ? 'Auto' : p.model.name}{!p.autoOn && p.model.effort ? ' · ' + p.model.effort : ''}</Text>
              <Ionicons name="chevron-down" size={12} color={theme.muted} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          {p.running && empty && !rec ? (
            <Pressable onPress={p.onStop} style={[s.sendBtn, { backgroundColor: theme.danger }]} accessibilityLabel="Parar"><Ionicons name="stop" size={16} color="#fff" /></Pressable>
          ) : !empty && !rec ? (
            <Pressable onPress={p.onSend} disabled={p.sending} style={[s.sendBtn, p.sending && { opacity: 0.6 }]} accessibilityLabel="Enviar">
              {p.sending ? <ActivityIndicator size="small" color={theme.accentText} /> : <Ionicons name="arrow-up" size={20} color={theme.accentText} />}
            </Pressable>
          ) : (
            <View {...pan.panHandlers} style={[s.mic, rec && { backgroundColor: theme.danger, transform: [{ scale: 1.25 }] }]} accessibilityLabel="Segure para gravar áudio" accessibilityRole="button">
              <Ionicons name="mic" size={20} color={rec ? '#fff' : theme.text} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

function AttachBtn({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.attachBtn, pressed && { opacity: 0.6 }]}>
      <View style={s.attachIc}><Ionicons name={icon} size={22} color={theme.accent} /></View>
      <Text style={{ color: theme.text, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 10, paddingTop: 6, gap: 6 },
  box: { backgroundColor: theme.card, borderRadius: 22, padding: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, gap: 4 },
  input: { color: theme.text, fontSize: 16, maxHeight: 160, minHeight: 40, paddingHorizontal: 8, paddingTop: Platform.OS === 'ios' ? 10 : 6, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  muted: { color: theme.muted, fontSize: 12 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' },
  mic: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.cardAlt, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: 'transparent' },
  recBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.danger },
  recTime: { color: theme.text, fontVariant: ['tabular-nums'], fontWeight: '700' },
  pop: { backgroundColor: theme.card, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, paddingVertical: 4 },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  popTitle: { color: theme.text, fontWeight: '700' },
  attach: { flexDirection: 'row', gap: 10, justifyContent: 'center', backgroundColor: theme.card, borderRadius: 16, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  attachBtn: { alignItems: 'center', gap: 4, width: 80 },
  attachIc: { width: 48, height: 48, borderRadius: 14, backgroundColor: theme.cardAlt, alignItems: 'center', justifyContent: 'center' },
  pf: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6, borderRadius: 12, backgroundColor: theme.cardAlt },
  pfImg: { width: 40, height: 40, borderRadius: 8, backgroundColor: theme.bg },
  pfX: { position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: theme.border, alignItems: 'center', justifyContent: 'center' },
});
