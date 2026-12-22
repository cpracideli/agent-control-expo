// Composer do chat: flutuante em Liquid Glass (GlassGroup + GlassSurface isInteractive), texto multilinha,
// anexos (galeria, câmera, arquivos), nota de voz estilo WhatsApp (segure para gravar, solte para enviar,
// deslize ← para descartar, ↑ para travar; toque rápido trava), autocomplete de @bot e /skill, e botão parar.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderHandlers,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import type { SFSymbol } from 'sf-symbols-typescript';
import Reanimated, { useReducedMotion } from 'react-native-reanimated';
import { useTheme } from '@/constants/theme';
import { PressableScale, PulseDot } from '@/components/motion';
import { popIn } from '@/lib/motion';
import { GlassGroup, GlassSurface, NativeIcon, haptic as glassHaptic, type IoniconsName } from '@/components/glass';
import type { Bot } from '@/lib/chat/bridge';
import { MAX_FILE, fmtClock, fmtSize, stopAudio } from '@/lib/chat/media';
import { IconBtn, useToast } from './kit';
import { BotAvatar } from './parts';

export type PendingFile = { key: string; uri: string; name: string; type: string; size: number; preview?: string };
export type VoiceClip = { uri: string; type: string; name: string };
export type ComposerHandle = { focus: () => void };

type Props = {
  text: string;
  setText: (t: string | ((p: string) => string)) => void;
  files: PendingFile[];
  setFiles: (f: PendingFile[] | ((p: PendingFile[]) => PendingFile[])) => void;
  onSend: () => void;
  onSendVoice: (v: VoiceClip) => void;
  onStop: () => void;
  sending: boolean;
  running: boolean;
  disabled?: boolean;
  bots: Bot[];
  skills: any[];
  model: { name: string; effort: string } | null;
  autoOn: boolean;
  onModel: () => void;
  limited: boolean;
  placeholder?: string;
};

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(p, ref) {
  const t = useTheme();
  const reduce = useReducedMotion();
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
    const all = [
      { id: 'todos', name: '@todos', description: 'Chama todos os bots do grupo, um por vez' } as Bot,
      ...p.bots,
    ];
    return all
      .filter((x) => !mentionQ || x.id.toLowerCase().includes(mentionQ) || x.name.toLowerCase().includes(mentionQ))
      .slice(0, 6);
  }, [mentionQ, p.bots]);

  const skillQ = useMemo(() => {
    const m = p.text.match(/^\/([a-zA-Z0-9_-]*)$/);
    return m ? m[1].toLowerCase() : null;
  }, [p.text]);

  const skillItems = useMemo(
    () =>
      skillQ === null
        ? []
        : (p.skills || [])
            .filter(
              (sk) =>
                !skillQ ||
                sk.slug.toLowerCase().includes(skillQ) ||
                (sk.name || '').toLowerCase().includes(skillQ),
            )
            .slice(0, 6),
    [skillQ, p.skills],
  );

  const acOpen = (mentionItems.length > 0 || skillItems.length > 0) && dismissed !== p.text;

  // ---------- anexos ----------
  const addAssets = (list: { uri: string; name?: string | null; mimeType?: string | null; size?: number | null }[]) => {
    const add: PendingFile[] = [];
    for (const a of list) {
      const size = a.size || 0;
      const name = a.name || a.uri.split('/').pop() || 'arquivo';
      if (size > MAX_FILE) {
        toast(name + ' passa de 25 MB', 'err');
        continue;
      }
      const type = a.mimeType || 'application/octet-stream';
      add.push({
        key: Math.random().toString(36).slice(2),
        uri: a.uri,
        name,
        type,
        size,
        preview: type.startsWith('image/') ? a.uri : undefined,
      });
    }
    p.setFiles((x) => [...x, ...add].slice(0, 10));
  };

  const pickImages = async () => {
    setAttachOpen(false);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 0.85,
        selectionLimit: 10,
      });
      if (!r.canceled) {
        addAssets(
          r.assets.map((a) => ({
            uri: a.uri,
            name: a.fileName,
            mimeType: a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'),
            size: a.fileSize,
          })),
        );
      }
    } catch (e: any) {
      toast(e?.message || 'Não foi possível abrir a galeria', 'err');
    }
  };

  const takePhoto = async () => {
    setAttachOpen(false);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        toast('Permita o acesso à câmera nas configurações', 'err');
        return;
      }
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.85 });
      if (!r.canceled) {
        addAssets(
          r.assets.map((a) => ({
            uri: a.uri,
            name: a.fileName || 'foto-' + Date.now() + (a.type === 'video' ? '.mp4' : '.jpg'),
            mimeType: a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'),
            size: a.fileSize,
          })),
        );
      }
    } catch (e: any) {
      toast(e?.message || 'Não foi possível abrir a câmera', 'err');
    }
  };

  const pickDocs = async () => {
    setAttachOpen(false);
    try {
      const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
      if (!r.canceled) {
        addAssets(r.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size })));
      }
    } catch (e: any) {
      toast(e?.message || 'Não foi possível selecionar o arquivo', 'err');
    }
  };

  // ---------- gravação ----------
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [rec, setRec] = useState<null | { locked: boolean; started: number }>(null);
  const [holdX] = useState(() => new Animated.Value(0));
  const recRef = useRef(rec);
  const startedAt = useRef(0);
  const ready = useRef(false);
  const ended = useRef<null | 'send' | 'cancel' | 'lock'>(null);

  const startRec = async () => {
    stopAudio();
    ready.current = false;
    ended.current = null;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        toast('Microfone negado: permita nas configurações', 'err');
        setRec(null);
        return false;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
      await recorder.prepareToRecordAsync();
      recorder.record();
      ready.current = true;
      glassHaptic.medium();
      return true;
    } catch (e: any) {
      ready.current = false;
      setRec(null);
      holdX.setValue(0);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      toast(e?.message || 'Não foi possível iniciar a gravação', 'err');
      return false;
    }
  };

  const finish = async (how: 'send' | 'cancel') => {
    const wasReady = ready.current;
    ready.current = false;
    setRec(null);
    holdX.setValue(0);
    if (!wasReady) return;
    try {
      await recorder.stop();
    } catch {}
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (how === 'cancel') {
      glassHaptic.light();
      return;
    }
    const uri = recorder.uri;
    if (!uri) {
      toast('Gravação vazia', 'err');
      return;
    }
    glassHaptic.medium();
    const webm = Platform.OS === 'web' && !/\.m4a$/i.test(uri);
    p.onSendVoice({ uri, type: webm ? 'audio/webm' : 'audio/mp4', name: webm ? 'voz.webm' : 'voz.m4a' });
  };

  const startRecRef = useRef(startRec);
  const finishRef = useRef(finish);
  useEffect(() => {
    recRef.current = rec;
    startRecRef.current = startRec;
    finishRef.current = finish;
  });

  useEffect(
    () => () => {
      if (ready.current) {
        try {
          recorder.stop();
        } catch {}
      }
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const [panHandlers, setPanHandlers] = useState<GestureResponderHandlers>({});
  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => !recRef.current,
      onMoveShouldSetPanResponder: () => Boolean(recRef.current && !recRef.current.locked),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startedAt.current = Date.now();
        setRec({ locked: false, started: Date.now() });
        startRecRef.current().then((ok) => {
          if (!ok) return;
          if (ended.current === 'cancel') finishRef.current('cancel');
          else if (ended.current) setRec((r) => (r ? { ...r, locked: true } : r));
        });
      },
      onPanResponderMove: (_e, g) => {
        if (!recRef.current || recRef.current.locked || ended.current) return;
        holdX.setValue(Math.min(0, g.dx));
        if (g.dx < -110) {
          ended.current = 'cancel';
          finishRef.current('cancel');
        } else if (g.dy < -80) {
          ended.current = 'lock';
          glassHaptic.light();
          holdX.setValue(0);
          setRec((r) => (r ? { ...r, locked: true } : r));
        }
      },
      onPanResponderRelease: () => {
        if (ended.current) return;
        const quick = Date.now() - startedAt.current < 350;
        if (quick) {
          ended.current = 'lock';
          holdX.setValue(0);
          setRec((r) => (r ? { ...r, locked: true } : r));
          return;
        }
        ended.current = 'send';
        if (ready.current) finishRef.current('send');
        else setRec((r) => (r ? { ...r, locked: true } : r));
      },
      onPanResponderTerminate: () => {
        if (!ended.current) {
          ended.current = 'lock';
          setRec((r) => (r ? { ...r, locked: true } : r));
        }
      },
    });
    const raf = requestAnimationFrame(() => setPanHandlers(responder.panHandlers));
    return () => cancelAnimationFrame(raf);
  }, [holdX]);

  const empty = !p.text.trim() && !p.files.length;

  if (rec?.locked) {
    return (
      <View pointerEvents="box-none" style={s.wrap}>
        <GlassSurface isInteractive style={s.recBox}>
          <PulseDot color={t.danger} size={10} style={{ marginRight: 2 }} />
          <RecClock recorder={recorder} color={t.text} />
          <Text style={[s.muted, { color: t.muted, flex: 1 }]}>Gravando…</Text>
          <IconBtn icon="trash-outline" color={t.danger} label="Descartar" onPress={() => finish('cancel')} />
          <PressableScale
            scaleTo={0.9}
            onPress={() => finish('send')}
            style={[s.actionBtn, { backgroundColor: t.accent }]}
            accessibilityLabel="Enviar áudio"
          >
            <NativeIcon sf="arrow.up" fallback="arrow-up" size={17} color={t.accentText} weight="bold" />
          </PressableScale>
        </GlassSurface>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={s.wrap}>
      {acOpen ? (
        <GlassSurface style={s.pop}>
          {mentionItems.length
            ? mentionItems.map((it) => (
                <Pressable
                  key={it.id}
                  style={({ pressed }) => [s.popRow, pressed && { backgroundColor: t.sunken }]}
                  onPress={() => {
                    glassHaptic.selection();
                    p.setText((prev) =>
                      prev.replace(/@[\p{L}\p{N}_-]*$/u, it.id === 'todos' ? '@todos ' : '@' + it.id + ' '),
                    );
                    input.current?.focus();
                  }}
                >
                  {it.id === 'todos' ? (
                    <View style={[s.allIc, { backgroundColor: t.accent + '20' }]}>
                      <NativeIcon sf="person.2.fill" fallback="people-outline" size={13} color={t.accent} />
                    </View>
                  ) : (
                    <BotAvatar bot={it} size={22} />
                  )}
                  <Text style={[s.popTitle, { color: t.text }]}>
                    {it.id === 'todos' ? '@todos' : it.name}
                  </Text>
                  {it.id !== 'todos' ? <Text style={[s.muted, { color: t.muted }]}>@{it.id}</Text> : null}
                  <Text style={[s.muted, { color: t.muted, flex: 1 }]} numberOfLines={1}>
                    {it.description}
                  </Text>
                </Pressable>
              ))
            : skillItems.map((sk) => (
                <Pressable
                  key={sk.slug}
                  style={({ pressed }) => [s.popRow, pressed && { backgroundColor: t.sunken }]}
                  onPress={() => {
                    glassHaptic.selection();
                    p.setText('/' + sk.slug + ' ');
                    input.current?.focus();
                  }}
                >
                  <NativeIcon sf="wand.and.stars" fallback="color-wand-outline" size={16} color={t.accent} />
                  <Text style={[s.popTitle, { color: t.text }]}>/{sk.slug}</Text>
                  <Text style={[s.muted, { color: t.muted, flex: 1 }]} numberOfLines={1}>
                    {sk.description || sk.name}
                  </Text>
                </Pressable>
              ))}
          <Pressable
            onPress={() => setDismissed(p.text)}
            style={{ alignSelf: 'center', paddingVertical: 5, paddingHorizontal: 12 }}
          >
            <Text style={[s.muted, { color: t.muted }]}>fechar</Text>
          </Pressable>
        </GlassSurface>
      ) : null}

      {attachOpen ? (
        <GlassSurface style={s.attach}>
          <AttachBtn
            sf="photo.on.rectangle"
            fallback="images-outline"
            color={t.indigo}
            label="Galeria"
            onPress={pickImages}
          />
          <AttachBtn
            sf="camera.fill"
            fallback="camera-outline"
            color={t.accent}
            label="Câmera"
            onPress={takePhoto}
          />
          <AttachBtn
            sf="doc.fill"
            fallback="document-attach-outline"
            color={t.teal}
            label="Arquivo"
            onPress={pickDocs}
          />
        </GlassSurface>
      ) : null}

      <GlassGroup spacing={8} pointerEvents="box-none" style={s.dockRow}>
        {!rec ? (
          <Pressable
            onPress={() => {
              glassHaptic.light();
              setAttachOpen((o) => !o);
            }}
            accessibilityRole="button"
            accessibilityLabel={attachOpen ? 'Fechar anexos' : 'Anexar arquivo ou foto'}
            style={({ pressed }) => ({
              opacity: pressed ? 0.8 : 1,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            })}
          >
            <GlassSurface isInteractive style={s.attachToggle}>
              <NativeIcon
                sf={attachOpen ? 'xmark' : 'plus'}
                fallback={attachOpen ? 'close' : 'add'}
                size={20}
                color={attachOpen ? t.accent : t.text}
                weight="semibold"
              />
            </GlassSurface>
          </Pressable>
        ) : null}

        <GlassSurface isInteractive style={s.pillBox}>
          {p.files.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 6 }}
            >
              {p.files.map((f, i) => (
                <View key={f.key} style={[s.pf, { backgroundColor: t.sunken, borderColor: t.border }]}>
                  {f.preview ? (
                    <Image source={{ uri: f.preview }} style={[s.pfImg, { backgroundColor: t.cardAlt }]} />
                  ) : (
                    <View
                      style={[
                        s.pfImg,
                        { backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' },
                      ]}
                    >
                      <NativeIcon sf="doc.text" fallback="document-text-outline" size={18} color={t.muted} />
                    </View>
                  )}
                  <View style={{ maxWidth: 110 }}>
                    <Text style={{ color: t.text, fontSize: 12, fontWeight: '500' }} numberOfLines={1}>
                      {f.name}
                    </Text>
                    <Text style={[s.muted, { color: t.muted }]}>{f.size ? fmtSize(f.size) : ''}</Text>
                  </View>
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      glassHaptic.light();
                      p.setFiles((x) => x.filter((_, j) => j !== i));
                    }}
                    style={[s.pfX, { backgroundColor: t.card, borderColor: t.border }]}
                  >
                    <NativeIcon sf="xmark" fallback="close" size={10} color={t.text} weight="bold" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          ) : null}

          <View style={s.pillInner}>
            {rec ? (
              <View style={[s.recInline]}>
                <PulseDot color={t.danger} size={10} style={{ marginRight: 2 }} />
                <RecClock recorder={recorder} color={t.text} />
                <Animated.View
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    transform: [{ translateX: Animated.multiply(holdX, 0.5) }],
                  }}
                >
                  <NativeIcon sf="chevron.left" fallback="chevron-back" size={13} color={t.muted} />
                  <Text style={[s.muted, { color: t.muted }]} numberOfLines={1}>
                    deslize para cancelar · arraste para travar
                  </Text>
                </Animated.View>
              </View>
            ) : (
              <TextInput
                ref={input}
                value={p.text}
                onChangeText={(val) => p.setText(val)}
                placeholder={p.placeholder || 'Mensagem para o agente…'}
                placeholderTextColor={t.muted}
                selectionColor={t.accent}
                multiline
                style={[s.input, { color: t.text }]}
                editable={!p.disabled}
                textAlignVertical="center"
                onKeyPress={(e: any) => {
                  if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                    e.preventDefault?.();
                    p.onSend();
                  }
                }}
              />
            )}

            {p.running && empty && !rec ? (
              <Reanimated.View key="stop" entering={reduce ? undefined : popIn}>
                <PressableScale
                  scaleTo={0.9}
                  onPress={() => {
                    glassHaptic.medium();
                    p.onStop();
                  }}
                  style={[s.actionBtn, { backgroundColor: t.danger }]}
                  accessibilityLabel="Parar"
                >
                  <NativeIcon sf="stop.fill" fallback="stop" size={14} color="#ffffff" />
                </PressableScale>
              </Reanimated.View>
            ) : !empty && !rec ? (
              <Reanimated.View key="send" entering={reduce ? undefined : popIn}>
                <PressableScale
                  scaleTo={0.9}
                  onPress={() => {
                    glassHaptic.medium();
                    p.onSend();
                  }}
                  disabled={p.sending}
                  style={[s.actionBtn, { backgroundColor: t.accent, opacity: p.sending ? 0.65 : 1 }]}
                  accessibilityLabel="Enviar"
                >
                  {p.sending ? (
                    <ActivityIndicator size="small" color={t.accentText} />
                  ) : (
                    <NativeIcon sf="arrow.up" fallback="arrow-up" size={17} color={t.accentText} weight="bold" />
                  )}
                </PressableScale>
              </Reanimated.View>
            ) : (
              <View
                {...panHandlers}
                style={[
                  s.actionBtn,
                  { backgroundColor: rec ? t.danger : t.sunken },
                  rec && { transform: [{ scale: 1.18 }] },
                ]}
                accessibilityLabel="Segure para gravar áudio"
                accessibilityRole="button"
              >
                <NativeIcon
                  sf="mic.fill"
                  fallback="mic"
                  size={17}
                  color={rec ? '#ffffff' : t.text}
                  weight="semibold"
                />
              </View>
            )}
          </View>
        </GlassSurface>
      </GlassGroup>
    </View>
  );
});

function RecClock({
  recorder,
  color,
}: {
  recorder: ReturnType<typeof useAudioRecorder>;
  color: string;
}) {
  const recState = useAudioRecorderState(recorder, 250);
  const secs = Math.floor((recState.durationMillis || 0) / 1000);
  return <Text style={[s.recTime, { color }]}>{fmtClock(secs)}</Text>;
}

function AttachBtn({
  sf,
  fallback,
  color,
  label,
  onPress,
}: {
  sf: SFSymbol;
  fallback: IoniconsName;
  color: string;
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        glassHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [s.attachBtn, pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}
    >
      <View style={[s.attachIc, { backgroundColor: color + '1f' }]}>
        <NativeIcon sf={sf} fallback={fallback} size={22} color={color} weight="semibold" />
      </View>
      <Text style={{ color: t.text, fontSize: 12, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6, gap: 8 },
  dockRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  attachToggle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBox: {
    flex: 1,
    minHeight: 44,
    borderRadius: 24,
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  pillInner: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    maxHeight: 140,
    minHeight: 34,
    paddingLeft: 10,
    paddingRight: 4,
    paddingTop: Platform.OS === 'ios' ? 7 : 6,
    paddingBottom: Platform.OS === 'ios' ? 6 : 6,
  },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recInline: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 8,
  },
  recBox: {
    minHeight: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 7,
    paddingVertical: 6,
  },
  recDot: { width: 10, height: 10, borderRadius: 5 },
  recTime: { fontVariant: ['tabular-nums'], fontWeight: '700', fontSize: 14 },
  muted: { fontSize: 12 },
  pop: { borderRadius: 18, paddingVertical: 6, overflow: 'hidden' },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingVertical: 10 },
  popTitle: { fontWeight: '600', fontSize: 14.5 },
  allIc: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  attach: { flexDirection: 'row', gap: 14, justifyContent: 'center', borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14 },
  attachBtn: { alignItems: 'center', gap: 5, width: 78 },
  attachIc: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pfImg: { width: 38, height: 38, borderRadius: 8 },
  pfX: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
