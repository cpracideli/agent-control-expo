// Ligação com o bot da conversa atual (equivale ao LiveVoiceCallModal do painel), em tela cheia estilo FaceTime.
// - Tempo real: Gemini Live full-duplex via LiveEngine (WebView oculta).
// - Por turno: ClassicCall (grava → bot responde → TTS), usado se o tempo real falhar ou por escolha.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { SFSymbol } from 'sf-symbols-typescript';
import { NativeIcon, haptic, type IoniconsName } from '@/components/glass';
import { PressableScale } from '@/components/motion';
import { BotAvatar, absUrl } from '@/components/chat/parts';
import { chatApi, mediaSource, type Bot, type Message } from '@/lib/chat/bridge';
import { stopAudio } from '@/lib/chat/media';
import { ClassicCall } from '@/lib/voice/classicCall';
import { voiceWsUrl, type CallState, type EngineEvent } from '@/lib/voice/engineHtml';
import { LiveEngine, type LiveEngineHandle } from './LiveEngine';

type Line = { id: number; role: 'user' | 'assistant'; text: string; final: boolean };
type Props = {
  chatId: string;
  bot?: Bot;
  messages: Message[];
  /** Ferramenta em execução na resposta atual (modo por turno). */
  toolName?: string;
  checkBlocked: () => string;
  onClose: () => void;
};

const READY_TIMEOUT_MS = 20000;
const RED = '#ff453a';

export function VoiceCall(p: Props) {
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={p.onClose}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <CallRoot {...p} />
      </SafeAreaProvider>
    </Modal>
  );
}

function CallRoot(p: Props) {
  const [mode, setMode] = useState<'checking' | 'denied' | 'realtime' | 'classic'>('checking');
  const [capable, setCapable] = useState(false);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const level = useSharedValue(0);

  // Tela acesa durante a ligação: com ela bloqueada o iOS corta o microfone.
  useEffect(() => {
    activateKeepAwakeAsync('voice-call').catch(() => {});
    return () => {
      deactivateKeepAwake('voice-call').catch(() => {});
    };
  }, []);

  useEffect(() => {
    let alive = true;
    stopAudio();
    (async () => {
      const perm = await requestRecordingPermissionsAsync().catch(() => null);
      if (!alive) return;
      if (!perm?.granted) {
        setMode('denied');
        return;
      }
      const st = await chatApi.voiceStatus().catch(() => null);
      if (!alive) return;
      const ok = Boolean(st?.realtime);
      setCapable(ok);
      if (!ok) setNote(st?.reason ? 'chave Gemini não configurada na ponte' : 'ponte não respondeu');
      setMode(ok ? 'realtime' : 'classic');
    })();
    return () => {
      alive = false;
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, []);

  const toClassic = useCallback((reason: string) => {
    setNote(reason);
    setMode('classic');
  }, []);
  const hangup = () => {
    haptic.medium();
    p.onClose();
  };

  if (mode === 'realtime') {
    return (
      <RealtimeCall key={attempt} {...p} level={level} onClose={hangup} toClassic={toClassic} onRetry={() => setAttempt((n) => n + 1)} />
    );
  }
  if (mode === 'classic') {
    return (
      <TurnCall {...p} level={level} note={note} onClose={hangup} toRealtime={capable ? () => { setNote(''); setMode('realtime'); } : undefined} />
    );
  }
  const denied = mode === 'denied';
  return (
    <CallScreen
      bot={p.bot}
      level={level}
      state={denied ? 'error' : 'connecting'}
      status={denied ? 'Microfone bloqueado' : 'Chamando…'}
      sub={denied ? 'Libere o microfone para este app nos Ajustes e ligue de novo.' : ''}
      lines={[]}
      chips={denied && Platform.OS !== 'web' ? [{ label: 'Abrir Ajustes', onPress: () => Linking.openSettings() }] : []}
      onClose={hangup}
    />
  );
}

// ---------- tempo real ----------
function RealtimeCall({ chatId, bot, level, onClose, toClassic, onRetry }: Props & {
  level: SharedValue<number>; toClassic: (reason: string) => void; onRetry: () => void;
}) {
  const engine = useRef<LiveEngineHandle>(null);
  const [state, setState] = useState<CallState>('connecting');
  const [muted, setMuted] = useState(false);
  const [started, setStarted] = useState(0);
  const [voice, setVoice] = useState('');
  const [recon, setRecon] = useState('');
  const [tool, setTool] = useState<{ status: string; detail: string } | null>(null);
  const [err, setErr] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const seq = useRef(0);
  const speaking = useRef(false);

  useEffect(() => {
    if (started || state === 'error') return;
    const id = setTimeout(() => toClassic('o tempo real demorou para conectar'), READY_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [started, state, toClassic]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') engine.current?.send({ type: 'resume' });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!tool || tool.status === 'running') return;
    const id = setTimeout(() => setTool(null), tool.status === 'error' ? 3500 : 1200);
    return () => clearTimeout(id);
  }, [tool]);

  const onEvent = (e: EngineEvent) => {
    switch (e.type) {
      case 'boot':
        engine.current?.send({ type: 'start', url: voiceWsUrl(chatId, bot?.id || 'default') });
        break;
      case 'state':
        speaking.current = e.state === 'speaking';
        setState(e.state);
        break;
      case 'level':
        level.set(withTiming(speaking.current ? e.output : e.input, { duration: 70 }));
        break;
      case 'ready':
        setErr('');
        setStarted((x) => x || Date.now());
        setVoice(e.voice || '');
        haptic.light();
        break;
      case 'transcript':
        setLines((prev) => mergeTranscript(prev, e, () => ++seq.current));
        break;
      case 'tool':
        setTool({ status: e.status, detail: e.detail || '' });
        break;
      case 'reconnecting':
        setRecon(e.active ? e.reason || 'Reconectando…' : '');
        break;
      case 'error':
        // Permissão já foi concedida ao app: falha de microfone aqui é da WebView, o modo por turno ainda funciona.
        if (e.micError) toClassic('microfone indisponível no tempo real');
        else {
          setErr(e.message);
          if (e.fatal) {
            speaking.current = false;
            setState('error');
          }
        }
        break;
      case 'fallback':
        toClassic(e.reason || 'indisponível no momento');
        break;
    }
  };

  const running = tool?.status === 'running';
  const status = running ? 'Executando no agente…'
    : recon ? recon
    : state === 'connecting' ? 'Chamando…'
    : state === 'speaking' ? 'Falando…'
    : state === 'muted' ? 'Microfone mudo'
    : state === 'error' ? 'Ligação interrompida'
    : 'Ouvindo…';
  const connected = Boolean(started) && state !== 'error';

  return (
    <>
      <CallScreen
        bot={bot}
        level={level}
        state={running || recon ? 'thinking' : state}
        status={status}
        started={started}
        sub={running ? tool?.detail || '' : state === 'speaking' ? 'Fale a qualquer momento para interromper' : voice ? 'Tempo real · voz ' + voice : ''}
        err={err}
        lines={lines}
        chips={[
          ...(state === 'speaking' ? [{ label: 'Interromper', onPress: () => { engine.current?.send({ type: 'interrupt' }); setMuted(false); } }] : []),
          ...(state === 'error' ? [{ label: 'Ligar de novo', onPress: onRetry }] : []),
        ]}
        muted={muted}
        onMute={connected ? () => {
          engine.current?.send({ type: 'mute', muted: !muted });
          setMuted(!muted);
        } : undefined}
        onSwitch={() => {
          engine.current?.send({ type: 'stop' });
          toClassic('');
        }}
        switchLabel="Por turno"
        onText={connected ? (text) => {
          engine.current?.send({ type: 'text', text });
          setLines((prev) => [...prev, { id: ++seq.current, role: 'user' as const, text, final: true }].slice(-24));
        } : undefined}
        onClose={() => {
          engine.current?.send({ type: 'stop' });
          onClose();
        }}
      />
      <LiveEngine ref={engine} onEvent={onEvent} />
    </>
  );
}

type Transcript = Extract<EngineEvent, { type: 'transcript' }>;
function mergeTranscript(prev: Line[], e: Transcript, nextId: () => number): Line[] {
  const last = prev[prev.length - 1];
  const open = last && last.role === e.role && !last.final;
  if (e.interrupted && !e.text && !e.delta) return open ? [...prev.slice(0, -1), { ...last, final: true }] : prev;
  if (open) {
    const text = e.final && e.text ? e.text : e.delta ? last.text + e.delta : e.text || last.text;
    return [...prev.slice(0, -1), { ...last, text, final: e.final }];
  }
  const text = e.text || e.delta;
  if (!text) return prev;
  // Eco final de algo já mostrado (texto digitado ou fala interrompida).
  if (last && last.role === e.role && last.final && e.final && last.text.trim() === text.trim()) return prev;
  return [...prev, { id: nextId(), role: e.role, text, final: e.final }].slice(-24);
}

// ---------- por turno ----------
function TurnCall({ chatId, bot, messages, toolName, checkBlocked, level, note, onClose, toRealtime }: Props & {
  level: SharedValue<number>; note: string; toRealtime?: () => void;
}) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true });
  const [state, setState] = useState<CallState>('connecting');
  const [heard, setHeard] = useState(false);
  const [muted, setMuted] = useState(false);
  const [err, setErr] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [started] = useState(() => Date.now());
  const seq = useRef(0);
  const call = useRef<ClassicCall | null>(null);
  const latest = useRef({ messages, checkBlocked });
  useEffect(() => { latest.current = { messages, checkBlocked }; });

  useEffect(() => {
    const c = new ClassicCall({
      chatId,
      recorder,
      getMessages: () => latest.current.messages,
      checkBlocked: () => latest.current.checkBlocked(),
      onState: (s) => { setState(s); if (s === 'sending' || s === 'thinking') setErr(''); },
      onLevel: (v) => level.set(withTiming(v, { duration: 110 })),
      onHeard: setHeard,
      onLine: (role, text) => setLines((prev) => [...prev, { id: ++seq.current, role, text, final: true }].slice(-24)),
      onError: setErr,
    });
    call.current = c;
    c.listen();
    const sub = AppState.addEventListener('change', (s) => {
      // Em segundo plano o iOS corta a gravação: ao voltar, recomeça a ouvir se era a vez do usuário.
      if (s === 'active') c.resume();
    });
    return () => {
      sub.remove();
      c.stop();
    };
  }, [chatId, recorder, level]);

  const waiting = state === 'sending' || state === 'thinking';
  const status = state === 'listening' ? (heard ? 'Ouvindo você…' : 'Pode falar…')
    : state === 'sending' ? 'Enviando…'
    : state === 'thinking' ? (toolName ? `Executando: ${toolName}` : 'Pensando…')
    : state === 'speaking' ? 'Falando…'
    : state === 'muted' ? 'Microfone mudo'
    : state === 'connecting' ? 'Preparando…'
    : 'Toque em "Falar"';
  const chips = [
    ...(state === 'listening' && heard ? [{ label: 'Enviar agora', onPress: () => call.current?.sendNow() }] : []),
    ...(state === 'speaking' ? [{ label: 'Interromper e falar', onPress: () => { setMuted(false); call.current?.interrupt(); } }] : []),
    ...(state === 'idle' ? [{ label: 'Falar', onPress: () => { setErr(''); setMuted(false); call.current?.interrupt(); } }] : []),
    ...(waiting ? [{ label: 'Parar resposta', onPress: () => { chatApi.stopChat(chatId).catch(() => {}); } }] : []),
  ];

  return (
    <CallScreen
      bot={bot}
      level={level}
      state={waiting ? 'thinking' : state}
      status={status}
      started={started}
      sub={note ? `Modo por turno (${note})` : 'Modo por turno: envia quando você pausa'}
      err={err}
      lines={lines}
      chips={chips}
      muted={muted}
      onMute={() => {
        call.current?.setMuted(!muted);
        setMuted(!muted);
      }}
      onSwitch={toRealtime}
      switchLabel="Tempo real"
      onText={waiting ? undefined : (text) => call.current?.sendText(text)}
      onClose={onClose}
    />
  );
}

// ---------- tela ----------
type Chip = { label: string; onPress: () => void };
type ScreenProps = {
  bot?: Bot; level: SharedValue<number>; state: CallState; status: string; sub?: string; err?: string; started?: number;
  lines: Line[]; chips: Chip[]; muted?: boolean; onMute?: () => void; onSwitch?: () => void; switchLabel?: string;
  onText?: (t: string) => void; onClose: () => void;
};

function CallScreen({ bot, level, state, status, sub, err, started, lines, chips, muted, onMute, onSwitch, switchLabel, onText, onClose }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [keys, setKeys] = useState(false);
  const [typed, setTyped] = useState('');
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const tint = bot?.color || '#5e5ce6';
  const avatar = bot?.avatar ? absUrl(bot.avatar) : '';
  const submit = () => {
    const v = typed.trim();
    if (!v || !onText) return;
    onText(v);
    setTyped('');
  };
  return (
    <View style={s.root}>
      {avatar ? <Image source={mediaSource(avatar)} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={60} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.18 }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,8,14,0.66)' }]} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, paddingTop: insets.top + (keys ? 8 : 28), paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View style={s.hero}>
          <Orb bot={bot} tint={tint} level={level} state={state} size={keys ? 84 : 148} />
          <Text style={s.name} numberOfLines={1}>{bot?.name || 'Agent'}</Text>
          <View style={s.statusRow} accessibilityLiveRegion="polite">
            {started ? <CallClock started={started} /> : null}
            <Text style={s.status} numberOfLines={1}>{status}</Text>
          </View>
          {sub ? <Text style={s.sub} numberOfLines={2}>{sub}</Text> : null}
          {err ? <Text style={s.err} numberOfLines={3}>{err}</Text> : null}
        </View>

        <ScrollView
          ref={list}
          style={s.lines}
          contentContainerStyle={s.linesIn}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        >
          {lines.map((l) => (
            <Text key={l.id} style={[s.line, l.role === 'user' ? s.lineUser : null, l.final ? null : { opacity: 0.75 }]}>
              {l.text}
            </Text>
          ))}
        </ScrollView>

        <View style={s.chips}>
          {chips.map((c) => (
            <PressableScale key={c.label} onPress={c.onPress} haptics="light" style={s.chip} accessibilityRole="button">
              <Text style={s.chipTxt}>{c.label}</Text>
            </PressableScale>
          ))}
        </View>

        {keys ? (
          <View style={s.typeRow}>
            <TextInput
              autoFocus
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={submit}
              submitBehavior="submit"
              returnKeyType="send"
              placeholder="Digite durante a ligação…"
              placeholderTextColor="rgba(255,255,255,0.5)"
              keyboardAppearance="dark"
              selectionColor="#ffffff"
              style={s.input}
            />
            <PressableScale onPress={submit} disabled={!typed.trim() || !onText} accessibilityLabel="Enviar" style={[s.sendBtn, { opacity: typed.trim() && onText ? 1 : 0.4 }]}>
              <NativeIcon sf="arrow.up" fallback="arrow-up" size={18} color="#111111" weight="bold" />
            </PressableScale>
          </View>
        ) : null}

        <View style={s.controls}>
          <RoundBtn
            sf={muted ? 'mic.slash.fill' : 'mic.fill'} fallback={muted ? 'mic-off' : 'mic'}
            label={muted ? 'Ativar' : 'Mudo'} on={muted} disabled={!onMute} onPress={onMute}
          />
          <RoundBtn sf="keyboard" fallback="keypad" label="Teclado" on={keys} disabled={!onText && !keys} onPress={() => setKeys(!keys)} />
          <RoundBtn sf="arrow.left.arrow.right" fallback="swap-horizontal" label={switchLabel || 'Modo'} disabled={!onSwitch} onPress={onSwitch} />
          <RoundBtn sf="phone.down.fill" fallback="call" label="Desligar" danger onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Avatar com dois halos que crescem com o áudio (microfone ao ouvir, voz do bot ao falar). */
function Orb({ bot, tint, level, state, size }: { bot?: Bot; tint: string; level: SharedValue<number>; state: CallState; size: number }) {
  const reduce = useReducedMotion();
  const breath = useSharedValue(0);
  // Chamando/pensando não tem nível de áudio: respira. Falando também, para o modo por turno (sem nível do TTS).
  const breathing = state === 'connecting' || state === 'thinking' || state === 'speaking';
  const reacts = state === 'listening' || state === 'speaking';
  useEffect(() => {
    if (breathing && !reduce) {
      const d = state === 'speaking' ? 420 : 950;
      breath.set(withRepeat(withSequence(withTiming(1, { duration: d }), withTiming(0, { duration: d })), -1));
    } else breath.set(withTiming(0, { duration: 200 }));
    return () => cancelAnimation(breath);
  }, [breathing, reduce, state, breath]);
  const inner = useAnimatedStyle(() => {
    const l = Math.max(reacts ? level.get() : 0, breath.get() * 0.28);
    return { opacity: 0.16 + l * 0.4, transform: [{ scale: 1.06 + (reduce ? 0 : l * 0.3) }] };
  });
  const outer = useAnimatedStyle(() => {
    const l = Math.max(reacts ? level.get() : 0, breath.get() * 0.28);
    return { opacity: l * 0.32, transform: [{ scale: 1.12 + (reduce ? 0 : l * 0.62) }] };
  });
  const face = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + (reduce || state !== 'speaking' ? 0 : level.get() * 0.05) }],
  }));
  const color = state === 'error' ? RED : tint;
  const ring = { position: 'absolute' as const, width: size, height: size, borderRadius: size / 2, backgroundColor: color };
  return (
    <View style={{ width: size * 1.5, height: size * 1.4, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[ring, outer]} />
      <Animated.View style={[ring, inner]} />
      <Animated.View style={[{ opacity: state === 'muted' ? 0.6 : 1 }, face]}>
        <BotAvatar bot={bot} size={size} />
      </Animated.View>
    </View>
  );
}

function CallClock({ started }: { started: number }) {
  const [now, setNow] = useState(started);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const sec = Math.max(0, Math.floor((now - started) / 1000));
  return <Text style={s.clock}>{String(Math.floor(sec / 60)).padStart(2, '0')}:{String(sec % 60).padStart(2, '0')}</Text>;
}

function RoundBtn({ sf, fallback, label, on, danger, disabled, onPress }: {
  sf: SFSymbol; fallback: IoniconsName; label: string; on?: boolean; danger?: boolean; disabled?: boolean; onPress?: () => void;
}) {
  return (
    <View style={[s.ctl, { opacity: disabled ? 0.35 : 1 }]}>
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        haptics={danger ? false : 'light'}
        scaleTo={0.92}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: Boolean(on), disabled: Boolean(disabled) }}
        style={[s.round, { backgroundColor: danger ? RED : on ? '#ffffff' : 'rgba(255,255,255,0.18)' }]}
      >
        <NativeIcon sf={sf} fallback={fallback} size={26} color={on && !danger ? '#111111' : '#ffffff'} weight="medium" />
      </PressableScale>
      <Text style={s.ctlLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0b12', overflow: 'hidden' },
  hero: { alignItems: 'center', paddingHorizontal: 24 },
  name: { color: '#ffffff', fontSize: 30, fontWeight: '700', letterSpacing: -0.6, marginTop: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  clock: { color: 'rgba(255,255,255,0.6)', fontSize: 16, fontVariant: ['tabular-nums'] },
  status: { color: 'rgba(255,255,255,0.88)', fontSize: 16, flexShrink: 1 },
  sub: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 6, textAlign: 'center' },
  err: { color: '#ff9f97', fontSize: 13.5, marginTop: 8, textAlign: 'center' },
  lines: { flex: 1, marginTop: 14 },
  linesIn: { paddingHorizontal: 28, paddingVertical: 8, gap: 10, flexGrow: 1, justifyContent: 'flex-end' },
  line: { color: '#ffffff', fontSize: 16.5, lineHeight: 23 },
  lineUser: { color: 'rgba(255,255,255,0.58)', textAlign: 'right', paddingLeft: 40 },
  chips: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8, minHeight: 40, marginVertical: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 18, height: 40, justifyContent: 'center' },
  chipTxt: { color: '#ffffff', fontSize: 14.5, fontWeight: '600' },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, marginBottom: 14 },
  input: { flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.16)', color: '#ffffff', fontSize: 16 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'space-evenly', paddingHorizontal: 12 },
  ctl: { alignItems: 'center', width: 80, gap: 7 },
  round: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  ctlLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12.5 },
});
