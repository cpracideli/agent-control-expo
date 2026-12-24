// Ligação minimizada: cápsula flutuante sobre o app. Tocar volta à ligação; arrastar encosta no lado mais próximo.
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GlassSurface, NativeIcon } from '@/components/glass';
import { PressableScale } from '@/components/motion';
import { BotAvatar } from '@/components/chat/parts';
import type { Bot } from '@/lib/chat/bridge';
import type { CallState } from '@/lib/voice/engineHtml';
import { clampRubber, project } from '@/lib/motion';
import { CallClock } from './CallClock';
import { RED, moodColor } from './CallVisuals';

const W = 176;
const H = 56;
const M = 12;

export function CallBubble({ bot, state, status, started, onOpen, onHangup }: {
  bot?: Bot; state: CallState; status: string; started?: number; onOpen: () => void; onHangup: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const minY = insets.top + 56;
  const maxY = Math.max(minY, height - insets.bottom - 160 - H);
  const maxX = width - W - M;
  const x = useSharedValue(maxX);
  const y = useSharedValue(minY);
  const from = useSharedValue({ x: 0, y: 0 });
  const pan = Gesture.Pan()
    .minDistance(6)
    .onStart(() => {
      from.set({ x: x.get(), y: y.get() });
    })
    .onUpdate((e) => {
      x.set(clampRubber(from.get().x + e.translationX, M, maxX, width));
      y.set(clampRubber(from.get().y + e.translationY, minY, maxY, height));
    })
    .onEnd((e) => {
      const tx = x.get() + project(e.velocityX, 0.99) + W / 2 < width / 2 ? M : maxX;
      const ty = Math.min(maxY, Math.max(minY, y.get() + project(e.velocityY, 0.99)));
      if (reduce) {
        x.set(withTiming(tx, { duration: 150 }));
        y.set(withTiming(ty, { duration: 150 }));
      } else {
        x.set(withSpring(tx, { damping: 26, stiffness: 260, velocity: e.velocityX }));
        y.set(withSpring(ty, { damping: 26, stiffness: 260, velocity: e.velocityY }));
      }
    });
  const pos = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  const color = moodColor(state, bot?.color || '#5e5ce6');
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[s.wrap, pos]}>
        <GlassSurface colorScheme="dark" tintColor="rgba(10,11,18,0.72)" fallbackBg="rgba(18,19,28,0.94)" style={s.pill}>
          <PressableScale onPress={onOpen} haptics="light" accessibilityRole="button" accessibilityLabel={`Voltar para a ligação com ${bot?.name || 'Agent'}`} style={s.open}>
            <View style={[s.ring, { borderColor: color }]}>
              <BotAvatar bot={bot} size={36} />
            </View>
            <View style={{ flex: 1 }}>
              {started ? <CallClock started={started} style={s.clock} /> : <Text style={s.clock}>Ligação</Text>}
              <Text style={s.status} numberOfLines={1}>{status}</Text>
            </View>
          </PressableScale>
          <PressableScale onPress={onHangup} accessibilityRole="button" accessibilityLabel="Desligar" hitSlop={8} style={s.end}>
            <NativeIcon sf="phone.down.fill" fallback="call" size={16} color="#ffffff" />
          </PressableScale>
        </GlassSurface>
      </Animated.View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, top: 0, width: W, height: H },
  pill: { flex: 1, borderRadius: H / 2, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, paddingRight: 9 },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  ring: { borderWidth: 2, borderRadius: 21, padding: 1 },
  clock: { color: '#ffffff', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  status: { color: 'rgba(255,255,255,0.7)', fontSize: 11.5 },
  end: { width: 36, height: 36, borderRadius: 18, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
});
