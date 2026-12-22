// Fecha modais em tela cheia arrastando para baixo (1:1 com o dedo, mola ao soltar, haptic leve).
import React from 'react';
import { StyleProp, ViewStyle, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SPRING_EXIT, SPRING_UI, clampRubber, project } from '@/lib/motion';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '@/components/glass';

export function useSwipeDown(onClose: () => void) {
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  const startY = useSharedValue(0);
  const closing = useSharedValue(false);
  const fire = React.useCallback(() => { haptic.light(); onClose(); }, [onClose]);
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(6)
        .failOffsetX([-20, 20])
        .onBegin(() => {
          // Interruptível: pega a folha no meio da mola de retorno.
          if (closing.get()) return;
          cancelAnimation(y);
          startY.set(y.get());
        })
        .onUpdate((e) => {
          if (closing.get()) return;
          y.set(clampRubber(startY.get() + e.translationY, 0, Infinity, 140));
        })
        .onEnd((e) => {
          if (closing.get()) return;
          const projected = y.get() + project(e.velocityY);
          if (e.velocityY > -200 && (y.get() > 110 || e.velocityY > 700 || projected > height * 0.35)) {
            closing.set(true);
            const done = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(fire); };
            y.set(
              reduce
                ? withTiming(height, { duration: 140 }, done)
                : withSpring(height, { ...SPRING_EXIT, velocity: Math.max(e.velocityY, 800) }, done),
            );
          } else {
            y.set(reduce ? withTiming(0, { duration: 140 }) : withSpring(0, { ...SPRING_UI, velocity: e.velocityY }));
          }
        }),
    [closing, fire, height, reduce, startY, y],
  );
  const anim = useAnimatedStyle(() => ({
    transform: [
      { translateY: y.get() },
      { scale: interpolate(y.get(), [0, height], [1, 0.9], Extrapolation.CLAMP) },
    ],
    opacity: interpolate(y.get(), [0, height * 0.6], [1, 0.4], Extrapolation.CLAMP),
    borderRadius: interpolate(y.get(), [0, 80], [0, 28], Extrapolation.CLAMP),
  }));
  return { pan, anim, y };
}

type Props = {
  onClose: () => void;
  children: React.ReactNode;
  /** Cor do fundo que escurece conforme o arrasto (padrão: sem scrim). */
  style?: StyleProp<ViewStyle>;
};

/** Envolve o conteúdo de um <Modal>: arrastar para baixo em qualquer ponto (que não rola na vertical) dispensa o modal. */
export function SwipeDownDismiss({ onClose, children, style }: Props) {
  const { pan, anim } = useSwipeDown(onClose);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ flex: 1 }, style, anim]}>{children}</Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
