// Componentes de motion reutilizáveis: PressableScale (press-scale com mola), PulseDot e Shimmer.
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { haptic as glassHaptic } from '@/components/glass';
import { EASE_OUT, SPRING_PRESS, enterStagger } from '@/lib/motion';
import { useTheme } from '@/constants/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  /** Escala no toque (0.96–0.98). */
  scaleTo?: number;
  /** Haptic disparado no pressIn (padrão: nenhum — o onPress costuma já ter o seu). */
  haptics?: 'light' | 'selection' | false;
  ref?: React.Ref<any>;
};

/** Pressable com press-scale: encolhe rápido (110ms easeOut) e volta com mola; respeita reduceMotion. */
export function PressableScale({
  style,
  scaleTo = 0.97,
  haptics = false,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: PressableScaleProps) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const [pressed, setPressed] = useState(false);
  const aStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * p.get() }],
  }));
  const resolved = typeof style === 'function' ? style({ pressed, hovered: false } as PressableStateCallbackType) : style;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        setPressed(true);
        if (!reduce) p.set(withTiming(1, { duration: 110, easing: EASE_OUT }));
        if (haptics === 'light') glassHaptic.light();
        else if (haptics === 'selection') glassHaptic.selection();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        p.set(withSpring(0, SPRING_PRESS));
        onPressOut?.(e);
      }}
      style={[resolved, aStyle]}
    />
  );
}

/** Ponto de estado com halo pulsante (ao vivo / rodando). */
export function PulseDot({ color, size = 8, active = true, style }: { color: string; size?: number; active?: boolean; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (!active || reduce) {
      cancelAnimation(v);
      v.set(0);
      return;
    }
    v.set(withRepeat(withSequence(withTiming(1, { duration: 1300, easing: EASE_OUT }), withTiming(0, { duration: 0 })), -1));
    return () => cancelAnimation(v);
  }, [active, reduce, v]);
  const halo = useAnimatedStyle(() => ({
    opacity: interpolate(v.get(), [0, 1], [0.55, 0]),
    transform: [{ scale: interpolate(v.get(), [0, 1], [1, 2.6]) }],
  }));
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      {active && !reduce ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: size, backgroundColor: color }, halo]}
        />
      ) : null}
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

/** Bloco de skeleton com brilho deslizante. */
export function Shimmer({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduce) return;
    v.set(withRepeat(withTiming(1, { duration: 1200, easing: EASE_OUT }), -1, false));
    return () => cancelAnimation(v);
  }, [reduce, v]);
  const band = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(v.get(), [0, 1], [-w * 0.6, w * 1.1]) }],
  }));
  const hi = t.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.5)';
  const pulse = useAnimatedStyle(() => ({ opacity: reduce ? 0.7 : interpolate(v.get(), [0, 0.5, 1], [0.7, 0.9, 0.7]) }));
  return (
    <Animated.View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ backgroundColor: t.sunken, overflow: 'hidden' }, style, pulse]}
    >
      {!reduce && w > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: w * 0.5, flexDirection: 'row' }, band]}>
          {[0.25, 0.6, 1, 0.6, 0.25].map((a, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: hi, opacity: a }} />
          ))}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** Suaviza a troca de tema: um véu com a cor anterior some em ~280ms por cima do novo tema. */
export function ThemeFade() {
  const t = useTheme();
  const reduce = useReducedMotion();
  const [veil, setVeil] = useState<string | null>(null);
  const prev = React.useRef({ isDark: t.isDark, bg: t.bg });
  const o = useSharedValue(0);
  useEffect(() => {
    if (prev.current.isDark === t.isDark) return;
    const from = prev.current.bg;
    prev.current = { isDark: t.isDark, bg: t.bg };
    if (reduce) return;
    setVeil(from);
    o.set(0.9);
    o.set(withTiming(0, { duration: 280, easing: EASE_OUT }));
    const id = setTimeout(() => setVeil(null), 320);
    return () => clearTimeout(id);
  }, [t.isDark, t.bg, reduce, o]);
  const st = useAnimatedStyle(() => ({ opacity: o.get() }));
  if (!veil) return null;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: veil, zIndex: 9999 }, st]} />;
}

function StaggerItem({ index, children }: { index: number; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return <Animated.View entering={enterStagger(index, reduce)}>{children}</Animated.View>;
}

/** Envolve um renderItem de FlatList: as ~8 primeiras linhas entram com fade + 8px escalonados. */
export function withStagger<P>(render: (info: P) => React.ReactElement | null) {
  return function StaggeredItem(info: P & { index: number }) {
    return <StaggerItem index={info.index}>{render(info)}</StaggerItem>;
  };
}
