// Visual da ligação: fundo que muda com o estado, orb com ondas dos dois lados e transcrição com fade no topo.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  interpolate,
  useAnimatedProps,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { BotAvatar } from '@/components/chat/parts';
import type { Bot } from '@/lib/chat/bridge';
import type { CallState } from '@/lib/voice/engineHtml';

export type Line = { id: number; role: 'user' | 'assistant'; text: string; final: boolean };
export type Levels = { mic: SharedValue<number>; bot: SharedValue<number> };
type Mood = 'listening' | 'thinking' | 'speaking' | 'off' | 'error';

const MIC = '#34d6b0';
const BUSY = '#ffb340';
const OFF = '#8e93a6';
export const RED = '#ff453a';

const moodOf = (s: CallState): Mood =>
  s === 'speaking' ? 'speaking'
    : s === 'listening' ? 'listening'
    : s === 'error' ? 'error'
    : s === 'muted' || s === 'idle' ? 'off'
    : 'thinking';
export const moodColor = (s: CallState, tint: string) =>
  ({ listening: MIC, thinking: BUSY, speaking: tint, off: OFF, error: RED })[moodOf(s)];

/** Relógio em segundos na thread de UI (parado com "Reduzir movimento"). */
function useClock() {
  const reduce = useReducedMotion();
  const clock = useSharedValue(0);
  const frame = useFrameCallback((f) => {
    clock.set(f.timeSinceFirstFrame / 1000);
  }, false);
  useEffect(() => {
    frame.setActive(!reduce);
    return () => frame.setActive(false);
  }, [frame, reduce]);
  return clock;
}

// ---------- fundo ----------
export function CallBackdrop({ state, tint, levels }: { state: CallState; tint: string; levels: Levels }) {
  const clock = useClock();
  const mood = moodOf(state);
  const glows: [Mood, string][] = [['listening', MIC], ['thinking', BUSY], ['speaking', tint], ['off', OFF], ['error', RED]];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#07080f', overflow: 'hidden' }]}>
      {glows.map(([k, c]) => <Glow key={k} color={c} on={k === mood} clock={clock} levels={levels} />)}
    </View>
  );
}

// Cada cor é um SVG fixo; só transform e opacidade animam.
function Glow({ color, on, clock, levels }: { color: string; on: boolean; clock: SharedValue<number>; levels: Levels }) {
  const { width: w, height: h } = useWindowDimensions();
  const vis = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    vis.set(withTiming(on ? 1 : 0, { duration: 650 }));
  }, [on, vis]);
  const top = useAnimatedStyle(() => {
    const t = clock.get();
    const l = Math.max(levels.mic.get(), levels.bot.get());
    return {
      opacity: vis.get() * (0.72 + l * 0.28),
      transform: [{ translateX: Math.sin(t * 0.32) * w * 0.09 }, { translateY: Math.cos(t * 0.25) * h * 0.025 }, { scale: 1 + l * 0.12 }],
    };
  });
  const bottom = useAnimatedStyle(() => {
    const t = clock.get();
    return {
      opacity: vis.get() * 0.5,
      transform: [{ translateX: Math.cos(t * 0.27) * w * 0.14 }, { translateY: Math.sin(t * 0.36) * h * 0.03 }],
    };
  });
  const id = 'g' + color.replace(/[^a-z0-9]/gi, '');
  const art = (k: string, o: number) => (
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id={id + k} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={color} stopOpacity={o} />
          <Stop offset="0.45" stopColor={color} stopOpacity={o * 0.42} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id + k})`} />
    </Svg>
  );
  return (
    <>
      <Animated.View style={[{ position: 'absolute', left: -w * 0.45, top: -h * 0.16, width: w * 1.9, height: h * 0.78 }, top]}>{art('a', 0.5)}</Animated.View>
      <Animated.View style={[{ position: 'absolute', left: -w * 0.5, bottom: -h * 0.26, width: w * 2, height: h * 0.52 }, bottom]}>{art('b', 0.42)}</Animated.View>
    </>
  );
}

// ---------- orb ----------
const APath = Animated.createAnimatedComponent(Path);
const POINTS = 40;

/** Círculo ondulado fechado (curvas quadráticas pelos pontos médios). */
function wave(c: number, r: number, amp: number, phase: number) {
  'worklet';
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < POINTS; i++) {
    const a = (i / POINTS) * Math.PI * 2;
    const k = r + amp * (Math.sin(a * 3 + phase) * 0.5 + Math.sin(a * 5 - phase * 1.4) * 0.3 + Math.sin(a * 2 + phase * 0.7) * 0.2);
    xs.push(c + Math.cos(a) * k);
    ys.push(c + Math.sin(a) * k);
  }
  const mid = (v: number[], i: number) => (v[i % POINTS] + v[(i + 1) % POINTS]) / 2;
  let d = `M${mid(xs, 0).toFixed(1)} ${mid(ys, 0).toFixed(1)}`;
  for (let i = 1; i <= POINTS; i++) {
    d += `Q${xs[i % POINTS].toFixed(1)} ${ys[i % POINTS].toFixed(1)} ${mid(xs, i).toFixed(1)} ${mid(ys, i).toFixed(1)}`;
  }
  return d + 'Z';
}

function Wave({ level, clock, box, r, color, opacity, gain, speed, idle, line }: {
  level: SharedValue<number>; clock: SharedValue<number>; box: number; r: number; color: string; opacity: number;
  gain: number; speed: number; idle: number; line?: boolean;
}) {
  const rest = useSharedValue(idle);
  useEffect(() => {
    rest.set(withTiming(idle, { duration: 350 }));
  }, [idle, rest]);
  const props = useAnimatedProps(() => {
    const t = clock.get();
    // Sem nível de áudio (pensando, TTS por turno) a onda respira sozinha.
    const l = Math.max(level.get(), rest.get() * (0.65 + 0.35 * Math.sin(t * 2.6)));
    return { d: wave(box / 2, r + l * r * gain * 0.55, 1.5 + l * r * gain * 0.6, t * speed) };
  });
  return (
    <APath
      animatedProps={props}
      fill={line ? 'none' : color}
      fillOpacity={line ? 0 : opacity}
      stroke={color}
      strokeOpacity={line ? opacity : 0}
      strokeWidth={line ? 2 : 0}
    />
  );
}

/** Avatar com duas ondas: a do bot (cor dele, preenchida) e a do microfone (verde, contorno). */
export function CallOrb({ bot, tint, levels, state, size }: { bot?: Bot; tint: string; levels: Levels; state: CallState; size: number }) {
  const clock = useClock();
  const reduce = useReducedMotion();
  const mood = moodOf(state);
  const box = size * 1.8;
  const r = size / 2 + 5;
  const main = mood === 'listening' ? tint : moodColor(state, tint);
  const idle = mood === 'speaking' ? 0.42 : mood === 'thinking' ? 0.26 : 0.06;
  const face = useAnimatedStyle(() => ({ transform: [{ scale: 1 + (reduce ? 0 : levels.bot.get() * 0.045) }] }));
  return (
    <View style={{ width: box, height: size * 1.5, alignItems: 'center', justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ position: 'absolute', width: box, height: box, top: (size * 1.5 - box) / 2 }}>
        <Svg width={box} height={box}>
          <Wave level={levels.bot} clock={clock} box={box} r={r + size * 0.06} color={main} opacity={0.16} gain={0.5} speed={-0.9} idle={idle} />
          <Wave level={levels.bot} clock={clock} box={box} r={r} color={main} opacity={0.34} gain={0.32} speed={1.3} idle={idle} />
          {mood === 'listening' || mood === 'speaking' ? (
            <>
              <Wave level={levels.mic} clock={clock} box={box} r={r + 3} color={MIC} opacity={0.95} gain={0.4} speed={1.7} idle={mood === 'listening' ? 0.1 : 0} line />
              <Wave level={levels.mic} clock={clock} box={box} r={r + 7} color={MIC} opacity={0.4} gain={0.58} speed={-1.2} idle={mood === 'listening' ? 0.14 : 0} line />
            </>
          ) : null}
        </Svg>
      </View>
      <Animated.View style={[{ opacity: mood === 'off' ? 0.6 : 1 }, face]}>
        <BotAvatar bot={bot} size={size} />
      </Animated.View>
    </View>
  );
}

// ---------- transcrição ----------
/** Frases viram blocos próprios para o fade do topo agir aos poucos mesmo numa fala longa. */
const phrases = (t: string) => t.match(/[^.!?…\n]+[.!?…]*\s*/g)?.map((x) => x.trim()).filter(Boolean) || [t];

export function Transcript({ lines, compact }: { lines: Line[]; compact?: boolean }) {
  const list = useAnimatedRef<Animated.ScrollView>();
  const follow = useRef(true);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
  });
  const toEnd = (animated: boolean) => (list.current as unknown as { scrollToEnd: (o: { animated: boolean }) => void } | null)?.scrollToEnd({ animated });
  return (
    <Animated.ScrollView
      ref={list}
      style={{ flex: 1, marginTop: 10 }}
      contentContainerStyle={s.linesIn}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onScrollBeginDrag={() => { follow.current = false; }}
      onMomentumScrollEnd={(e) => {
        const n = e.nativeEvent;
        follow.current = n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 60;
      }}
      onScrollEndDrag={(e) => {
        const n = e.nativeEvent;
        follow.current = n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 60;
      }}
      onLayout={() => toEnd(false)}
      onContentSizeChange={() => { if (follow.current) toEnd(true); }}
    >
      {lines.flatMap((l) => phrases(l.text).map((p, i) => (
        <Phrase key={l.id + ':' + i} y={y} first={i === 0} user={l.role === 'user'} text={p} dim={!l.final && l.role === 'user'} compact={compact} />
      )))}
    </Animated.ScrollView>
  );
}

function Phrase({ y, text, user, first, dim, compact }: {
  y: SharedValue<number>; text: string; user: boolean; first: boolean; dim: boolean; compact?: boolean;
}) {
  const top = useSharedValue(1e6);
  const h = useSharedValue(1);
  const fade = useAnimatedStyle(() => ({
    opacity: interpolate(top.get() - y.get(), [-h.get() * 0.7, 36], [0, 1], 'clamp'),
  }));
  return (
    <Animated.View
      onLayout={(e) => {
        top.set(e.nativeEvent.layout.y);
        h.set(e.nativeEvent.layout.height);
      }}
      style={[first ? { marginTop: 14 } : { marginTop: 2 }, user ? s.user : null, fade]}
    >
      <Text style={[user ? s.userTxt : s.botTxt, compact ? { fontSize: 16, lineHeight: 22 } : null, dim ? { opacity: 0.75 } : null]}>{text}</Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  linesIn: { paddingHorizontal: 26, paddingBottom: 10, paddingTop: 12 },
  user: { alignSelf: 'flex-end', maxWidth: '86%' },
  botTxt: { color: '#ffffff', fontSize: 20, lineHeight: 27, fontWeight: '600', letterSpacing: -0.3 },
  userTxt: { color: 'rgba(255,255,255,0.66)', fontSize: 16.5, lineHeight: 23, textAlign: 'right' },
});
