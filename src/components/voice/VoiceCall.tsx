// Ligação com o bot (equivale ao LiveVoiceCallModal do painel), em tela cheia ou minimizada numa cápsula.
// Fica na raiz do app: o motor não pode ser desmontado nem sair da janela ao minimizar ou trocar de aba, por isso a
// WebView mora FORA do Modal e o Modal é `overFullScreen` (o `fullScreen` do iOS tira da janela o que está atrás).
// - Tempo real: Gemini Live full-duplex via LiveEngine (WebView oculta).
// - Por turno: ClassicCall (grava → bot responde → TTS), usado se o tempo real falhar ou por escolha.
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Modal, Platform, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import type { SFSymbol } from 'sf-symbols-typescript';
import { GlassSurface, NativeIcon, haptic, type IoniconsName } from '@/components/glass';
import { PressableScale } from '@/components/motion';
import { chatApi, type Bot, type Message } from '@/lib/chat/bridge';
import { stopAudio } from '@/lib/chat/media';
import { useVoiceCall, voiceCall } from '@/lib/voice/callStore';
import { ClassicCall } from '@/lib/voice/classicCall';
import { voiceWsUrl, type CallState, type EngineEvent } from '@/lib/voice/engineHtml';
import { CallBubble } from './CallBubble';
import { CallClock } from './CallClock';
import { CallBackdrop, CallOrb, RED, Transcript, moodColor, type Levels, type Line } from './CallVisuals';
import { LiveEngine, type LiveEngineHandle } from './LiveEngine';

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

export function VoiceCallHost() {
  const call = useVoiceCall();
  useEffect(() => () => voiceCall.end(), []); // saiu da área logada
  if (!call) return null;
  return (
    <>
      <CallWindow />
      <CallRoot
      key={call.chatId}
      chatId={call.chatId}
      bot={call.bot}
      messages={call.messages}
      toolName={call.toolName}
      checkBlocked={voiceCall.checkBlocked}
      onClose={voiceCall.end}
    />
    </>
  );
}

function CallRoot(p: Props) {
  const [mode, setMode] = useState<'checking' | 'denied' | 'realtime' | 'classic'>('checking');
  const [capable, setCapable] = useState(false);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const mic = useSharedValue(0);
  const botLevel = useSharedValue(0);
  const levels = useMemo<Levels>(() => ({ mic, bot: botLevel }), [mic, botLevel]);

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
      <RealtimeCall key={attempt} {...p} levels={levels} onClose={hangup} toClassic={toClassic} onRetry={() => setAttempt((n) => n + 1)} />
    );
  }
  if (mode === 'classic') {
    return (
      <TurnCall {...p} levels={levels} note={note} onClose={hangup} toRealtime={capable ? () => { setNote(''); setMode('realtime'); } : undefined} />
    );
  }
  const denied = mode === 'denied';
  return (
    <CallScreen
      bot={p.bot}
      levels={levels}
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
function RealtimeCall({ chatId, bot, levels, onClose, toClassic, onRetry }: Props & {
  levels: Levels; toClassic: (reason: string) => void; onRetry: () => void;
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
  const mutedRef = useRef(false);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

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
        levels.mic.set(withTiming(mutedRef.current ? 0 : e.input, { duration: 70 }));
        levels.bot.set(withTiming(speaking.current ? e.output : 0, { duration: 70 }));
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
        levels={levels}
        state={running || recon ? 'thinking' : state}
        status={status}
        started={started}
        mode={voice ? 'Tempo real · ' + voice : 'Tempo real'}
        sub={running ? tool?.detail || '' : state === 'speaking' ? 'Fale a qualquer momento para interromper' : ''}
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

type TranscriptEvent = Extract<EngineEvent, { type: 'transcript' }>;
function mergeTranscript(prev: Line[], e: TranscriptEvent, nextId: () => number): Line[] {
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
function TurnCall({ chatId, bot, messages, toolName, checkBlocked, levels, note, onClose, toRealtime }: Props & {
  levels: Levels; note: string; toRealtime?: () => void;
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
      onLevel: (v) => levels.mic.set(withTiming(v, { duration: 110 })),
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
  }, [chatId, recorder, levels]);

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
      levels={levels}
      state={waiting ? 'thinking' : state}
      status={status}
      started={started}
      mode="Por turno"
      sub={note ? `Por turno: ${note}` : state === 'listening' ? 'Envia quando você faz uma pausa' : ''}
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
  bot?: Bot; levels: Levels; state: CallState; status: string; mode?: string; sub?: string; err?: string; started?: number;
  lines: Line[]; chips: Chip[]; muted?: boolean; onMute?: () => void; onSwitch?: () => void; switchLabel?: string;
  onText?: (t: string) => void; onClose: () => void;
};

// Os modos (checando, tempo real, por turno) só publicam o que mostrar; a janela é uma só. Se cada modo tivesse o seu
// Modal, a troca de modo dispensaria um e apresentaria outro ao mesmo tempo, o que o iOS não garante.
let face: ScreenProps | null = null;
const faceSubs = new Set<() => void>();
const publish = (p: ScreenProps | null) => {
  face = p;
  faceSubs.forEach((f) => f());
};
const subscribeFace = (f: () => void) => {
  faceSubs.add(f);
  return () => {
    faceSubs.delete(f);
  };
};

function CallScreen(p: ScreenProps) {
  useEffect(() => {
    publish(p);
  });
  return null;
}

function CallWindow() {
  const p = useSyncExternalStore(subscribeFace, () => face, () => face);
  useEffect(() => () => publish(null), []);
  const minimized = Boolean(useVoiceCall()?.minimized);
  const outer = useSafeAreaInsets();
  if (!p) return null;
  if (minimized) {
    return (
      <CallBubble bot={p.bot} state={p.state} status={p.status} started={p.started} onOpen={() => voiceCall.minimize(false)} onHangup={p.onClose} />
    );
  }
  return (
    <Modal visible transparent animationType="fade" presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={() => voiceCall.minimize(true)}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <StatusBar style="light" />
        <CallFace {...p} outerTop={outer.top} outerBottom={outer.bottom} />
      </SafeAreaProvider>
    </Modal>
  );
}

function CallFace({ bot, levels, state, status, mode, sub, err, started, lines, chips, muted, onMute, onSwitch, switchLabel, onText, onClose, outerTop, outerBottom }: ScreenProps & { outerTop: number; outerBottom: number }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [keys, setKeys] = useState(false);
  const [typed, setTyped] = useState('');
  const tint = bot?.color || '#5e5ce6';
  const small = height < 720;
  const talking = lines.length > 0;
  const tight = small && keys; // teclado aberto em tela pequena: só o essencial
  const orb = keys ? 64 : talking ? (small ? 96 : 132) : small ? 132 : 176;
  const submit = () => {
    const v = typed.trim();
    if (!v || !onText) return;
    onText(v);
    setTyped('');
  };
  // As margens ficam neste View: com behavior="padding" o KeyboardAvoidingView sobrescreve o próprio paddingBottom.
  // Dentro do Modal os insets podem chegar zerados no primeiro quadro; vale o maior entre os dois.
  const top = Math.max(insets.top, outerTop) + 8;
  const bottom = Math.max(insets.bottom, outerBottom, 12) + 4;
  return (
    <View style={s.root}>
      <CallBackdrop state={state} tint={tint} levels={levels} />
      <View style={{ flex: 1, paddingTop: top, paddingBottom: bottom }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={s.top}>
            <PressableScale onPress={() => voiceCall.minimize(true)} haptics="light" scaleTo={0.92} hitSlop={6} accessibilityRole="button" accessibilityLabel="Minimizar ligação">
              <GlassSurface colorScheme="dark" isInteractive fallbackBg="rgba(255,255,255,0.12)" style={s.topBtn}>
                <NativeIcon sf="chevron.down" fallback="chevron-down" size={18} color="#ffffff" weight="semibold" />
              </GlassSurface>
            </PressableScale>
            <View style={s.who}>
              <Text style={s.name} numberOfLines={1} maxFontSizeMultiplier={1.2}>{bot?.name || 'Agent'}</Text>
              <View style={s.metaRow}>
                {started ? <CallClock started={started} style={s.meta} /> : null}
                {mode ? <Text style={[s.meta, { flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{mode}</Text> : null}
              </View>
            </View>
            <View style={s.topBtn} />
          </View>

          <View style={[s.hero, talking || keys ? null : { flex: 1, justifyContent: 'center' }]}>
            {tight ? null : <CallOrb bot={bot} tint={tint} levels={levels} state={state} size={orb} />}
            <View style={s.statusRow} accessibilityLiveRegion="polite">
              <View style={[s.dot, { backgroundColor: moodColor(state, tint) }]} />
              <Text style={[s.status, keys || small ? { fontSize: 21 } : null]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{status}</Text>
            </View>
            {sub && !keys ? <Text style={s.sub} numberOfLines={2} maxFontSizeMultiplier={1.3}>{sub}</Text> : null}
            {err ? <Text style={s.err} numberOfLines={3} maxFontSizeMultiplier={1.3}>{err}</Text> : null}
          </View>

          {talking || keys ? <Transcript lines={lines} compact={keys || small} /> : null}

          {chips.length && !tight ? (
            <View style={s.chips}>
              {chips.map((c) => (
                <PressableScale key={c.label} onPress={c.onPress} haptics="light" accessibilityRole="button">
                  <GlassSurface colorScheme="dark" isInteractive fallbackBg="rgba(255,255,255,0.14)" style={s.chip}>
                    <Text style={s.chipTxt} maxFontSizeMultiplier={1.2}>{c.label}</Text>
                  </GlassSurface>
                </PressableScale>
              ))}
            </View>
          ) : null}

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

          <GlassSurface colorScheme="dark" fallbackBg="rgba(255,255,255,0.1)" style={s.bar}>
            <Ctl
              sf={muted ? 'mic.slash.fill' : 'mic.fill'} fallback={muted ? 'mic-off' : 'mic'}
              label={muted ? 'Ativar' : 'Mudo'} on={muted} disabled={!onMute} onPress={onMute} compact={tight}
            />
            <Ctl sf="keyboard" fallback="keypad" label="Teclado" on={keys} disabled={!onText && !keys} onPress={() => setKeys(!keys)} compact={tight} />
            <Ctl sf="arrow.left.arrow.right" fallback="swap-horizontal" label={switchLabel || 'Modo'} disabled={!onSwitch} onPress={onSwitch} compact={tight} />
            <Ctl sf="phone.down.fill" fallback="call" label="Desligar" danger onPress={onClose} compact={tight} />
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}

function Ctl({ sf, fallback, label, on, danger, disabled, compact, onPress }: {
  sf: SFSymbol; fallback: IoniconsName; label: string; on?: boolean; danger?: boolean; disabled?: boolean; compact?: boolean; onPress?: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptics={danger ? false : 'light'}
      scaleTo={0.93}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(on), disabled: Boolean(disabled) }}
      style={[s.ctl, { opacity: disabled ? 0.35 : 1 }]}
    >
      <View style={[s.round, danger ? s.danger : { backgroundColor: on ? '#ffffff' : 'rgba(255,255,255,0.13)' }]}>
        <NativeIcon sf={sf} fallback={fallback} size={danger ? 26 : 22} color={on && !danger ? '#111111' : '#ffffff'} weight="medium" />
      </View>
      {compact ? null : <Text style={s.ctlLabel} numberOfLines={1} maxFontSizeMultiplier={1.1}>{label}</Text>}
    </PressableScale>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07080f', overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  topBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  who: { flex: 1, alignItems: 'center' },
  name: { color: '#ffffff', fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  metaRow: { flexDirection: 'row', gap: 8, marginTop: 1 },
  meta: { color: 'rgba(255,255,255,0.66)', fontSize: 13, fontVariant: ['tabular-nums'] },
  hero: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: '100%' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  status: { color: '#ffffff', fontSize: 27, fontWeight: '700', letterSpacing: -0.7, flexShrink: 1 },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 14, lineHeight: 19, marginTop: 5, textAlign: 'center' },
  err: { color: '#ffb0a9', fontSize: 14, lineHeight: 19, marginTop: 6, textAlign: 'center' },
  chips: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { borderRadius: 22, paddingHorizontal: 18, height: 44, justifyContent: 'center' },
  chipTxt: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginTop: 10 },
  input: { flex: 1, height: 46, borderRadius: 23, paddingHorizontal: 17, backgroundColor: 'rgba(255,255,255,0.14)', color: '#ffffff', fontSize: 16 },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, marginTop: 12, paddingVertical: 11, paddingHorizontal: 8, borderRadius: 38 },
  ctl: { flex: 1, alignItems: 'center', gap: 5 },
  round: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  danger: { backgroundColor: RED, width: 66 },
  ctlLabel: { color: 'rgba(255,255,255,0.82)', fontSize: 12 },
});
