// Imagens em tela cheia: pinça e duplo toque para zoom, pan, arrastar para os lados (navega) e para baixo (fecha).
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SPRING_UI, clampRubber, project } from '@/lib/motion';
import { canonicalUrl, sourceFor, type MediaItem } from '@/lib/media/kinds';
import { Busy, Notice, type Action } from './common';

const MAX = 5;
const GAP = 16;
const clamp = (v: number, a: number, b: number) => {
  'worklet';
  return Math.min(b, Math.max(a, v));
};

export default function ImagePager({ items, index, onIndex, onTap, onDismiss, dismissY, errorActions }: {
  items: MediaItem[]; index: number; onIndex: (i: number) => void; onTap: () => void; onDismiss: (velocity: number) => void;
  dismissY: SharedValue<number>; errorActions: Action[];
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const { w, h } = size;
  const step = w + GAP;
  const count = items.length;
  const ratio = ratios[items[index]?.url] || 0;

  const x = useSharedValue(0);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const page = useSharedValue(index);
  const start = useSharedValue({ x: 0, tx: 0, ty: 0, s: 1, fx: 0, fy: 0 });
  const mode = useSharedValue<'' | 'zoom' | 'page' | 'dismiss'>('');

  useEffect(() => {
    page.set(index);
    if (w) x.set(withSpring(-index * step, SPRING_UI));
  }, [index, page, step, w, x]);

  // Até onde dá para arrastar a imagem ampliada sem mostrar fundo além da borda.
  const bounds = (s: number) => {
    'worklet';
    const dw = ratio && w / h > ratio ? h * ratio : w;
    const dh = ratio && w / h <= ratio ? w / ratio : h;
    return { x: Math.max(0, (dw * s - w) / 2), y: Math.max(0, (dh * s - h) / 2) };
  };
  const settle = (s: number, px: number, py: number) => {
    'worklet';
    const b = bounds(s);
    scale.set(withSpring(s, SPRING_UI));
    tx.set(withSpring(clamp(px, -b.x, b.x), SPRING_UI));
    ty.set(withSpring(clamp(py, -b.y, b.y), SPRING_UI));
  };

  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(8)
    .onStart(() => {
      cancelAnimation(x);
      cancelAnimation(tx);
      cancelAnimation(ty);
      start.set({ ...start.get(), x: x.get(), tx: tx.get(), ty: ty.get() });
      mode.set(scale.get() > 1.01 ? 'zoom' : '');
    })
    .onUpdate((e) => {
      const s0 = start.get();
      // A direção é decidida no primeiro deslocamento (no início do gesto ele ainda é zero).
      if (!mode.get() && (e.translationX || e.translationY)) mode.set(Math.abs(e.translationX) > Math.abs(e.translationY) ? 'page' : 'dismiss');
      if (mode.get() === 'zoom') {
        const b = bounds(scale.get());
        tx.set(clampRubber(s0.tx + e.translationX, -b.x, b.x, 120));
        ty.set(clampRubber(s0.ty + e.translationY, -b.y, b.y, 120));
      } else if (mode.get() === 'page') {
        x.set(clampRubber(s0.x + e.translationX, -(count - 1) * step, 0, 120));
      } else if (mode.get() === 'dismiss') {
        dismissY.set(clampRubber(e.translationY, 0, Infinity, 80));
      }
    })
    .onEnd((e) => {
      const m = mode.get();
      mode.set('');
      if (m === 'zoom') {
        settle(scale.get(), tx.get() + project(e.velocityX) * 0.3, ty.get() + project(e.velocityY) * 0.3);
      } else if (m === 'page') {
        const i = page.get();
        const moved = e.translationX + project(e.velocityX);
        const next = clamp(moved < -w / 2 ? i + 1 : moved > w / 2 ? i - 1 : i, 0, count - 1);
        page.set(next);
        x.set(withSpring(-next * step, { ...SPRING_UI, velocity: e.velocityX }));
        if (next !== i) scheduleOnRN(onIndex, next);
      } else if (m === 'dismiss') {
        if (dismissY.get() > 110 || e.velocityY > 700) scheduleOnRN(onDismiss, e.velocityY);
        else dismissY.set(withSpring(0, { ...SPRING_UI, velocity: e.velocityY }));
      }
    });

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      cancelAnimation(scale);
      cancelAnimation(tx);
      cancelAnimation(ty);
      start.set({ ...start.get(), s: scale.get(), tx: tx.get(), ty: ty.get(), fx: e.focalX - w / 2, fy: e.focalY - h / 2 });
    })
    .onUpdate((e) => {
      const s0 = start.get();
      const s = clamp(s0.s * e.scale, 0.6, MAX * 1.3);
      // O ponto entre os dedos fica parado (e acompanha quando os dedos andam).
      scale.set(s);
      tx.set(e.focalX - w / 2 - (s0.fx - s0.tx) * (s / s0.s));
      ty.set(e.focalY - h / 2 - (s0.fy - s0.ty) * (s / s0.s));
    })
    .onEnd(() => {
      settle(clamp(scale.get(), 1, MAX), tx.get(), ty.get());
    });

  const double = Gesture.Tap()
    .numberOfTaps(2)
    .maxDistance(12)
    .onEnd((e) => {
      if (scale.get() > 1.01) settle(1, 0, 0);
      else settle(2.5, -(e.x - w / 2) * 1.5, -(e.y - h / 2) * 1.5);
    });
  const single = Gesture.Tap().maxDistance(12).onEnd(() => {
    scheduleOnRN(onTap);
  });
  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(double, single));

  // Nova imagem começa sem zoom.
  useEffect(() => {
    scale.set(1);
    tx.set(0);
    ty.set(0);
  }, [index, scale, tx, ty]);

  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const zoom = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        style={{ flex: 1, overflow: 'hidden' }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          x.set(-index * (width + GAP));
          setSize({ w: width, h: height });
        }}
      >
        {w ? (
          <Animated.View style={[StyleSheet.absoluteFill, strip]}>
            {items.map((it, i) =>
              Math.abs(i - index) > 1 ? null : (
                <View key={it.url} style={{ position: 'absolute', left: i * step, width: w, height: h }}>
                  <Page item={it} zoom={i === index ? zoom : undefined} errorActions={errorActions}
                    onRatio={(r) => setRatios((cur) => (cur[it.url] === r ? cur : { ...cur, [it.url]: r }))} />
                </View>
              ),
            )}
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

function Page({ item, zoom, onRatio, errorActions }: { item: MediaItem; zoom?: object; onRatio: (r: number) => void; errorActions: Action[] }) {
  const [state, setState] = useState<'load' | 'ok' | 'error'>('load');
  if (state === 'error') return <Notice dark sf="photo" icon="image-outline" text="Não foi possível carregar a imagem." actions={errorActions} />;
  return (
    <Animated.View style={[{ flex: 1 }, zoom]}>
      <Image
        source={sourceFor(canonicalUrl(item.url))}
        style={{ flex: 1 }}
        contentFit="contain"
        allowDownscaling={false}
        transition={120}
        accessibilityLabel={item.name}
        onLoad={(e) => {
          setState('ok');
          if (e.source?.width && e.source?.height) onRatio(e.source.width / e.source.height);
        }}
        onError={() => setState('error')}
      />
      {state === 'load' ? <View style={StyleSheet.absoluteFill} pointerEvents="none"><Busy dark /></View> : null}
    </Animated.View>
  );
}
