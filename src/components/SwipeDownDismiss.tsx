// Fecha modais em tela cheia arrastando para baixo (1:1 com o dedo, mola ao soltar, haptic leve).
import React from 'react';
import { StyleProp, ViewStyle, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '@/components/glass';

export function useSwipeDown(onClose: () => void) {
  const { height } = useWindowDimensions();
  const y = useSharedValue(0);
  const fire = React.useCallback(() => { haptic.light(); onClose(); }, [onClose]);
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(12)
        .failOffsetX([-28, 28])
        .onUpdate((e) => { y.set(e.translationY > 0 ? e.translationY : e.translationY * 0.12); })
        .onEnd((e) => {
          if (y.get() > 110 || e.velocityY > 700) {
            y.set(withTiming(height, { duration: 180 }, (done) => { if (done) scheduleOnRN(fire); }));
          } else {
            y.set(withSpring(0, { damping: 24, stiffness: 320, mass: 0.85 }));
          }
        }),
    [fire, height, y],
  );
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }],
    opacity: interpolate(y.get(), [0, height * 0.6], [1, 0.4], Extrapolation.CLAMP),
  }));
  return { pan, anim };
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
