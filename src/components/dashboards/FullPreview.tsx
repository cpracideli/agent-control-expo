// Página (mini-app/dashboard) em tela cheia, com fechar por arrasto no header. Usada na aba Páginas e no chat.
import React, { useCallback, useEffect, useMemo } from 'react';
import { Modal, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '@/constants/theme';
import { GlassSurface, haptic as glassHaptic } from '@/components/glass';
import { IconBtn } from '@/components/ops/kit';
import type { PageItem } from '@/lib/dashboards/api';
import PagePreview from './PagePreview';

export default function FullPreview({ page, rev, onReload, onData, onClose, onCopy }: { page: PageItem | null; rev: number; onReload: () => void; onData: () => void; onClose: () => void; onCopy?: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const offscreenY = Math.max(height, 640);
  const translateY = useSharedValue(offscreenY);
  const startY = useSharedValue(0);
  const closing = useSharedValue(false);
  const didEnd = useSharedValue(false);

  useEffect(() => {
    if (!page) return;
    cancelAnimation(translateY);
    closing.set(false);
    didEnd.set(false);
    translateY.set(reducedMotion ? 24 : offscreenY);
    translateY.set(
      reducedMotion
        ? withTiming(0, { duration: 150 })
        : withSpring(0, { damping: 28, stiffness: 320, mass: 0.85 }),
    );
  }, [page, closing, didEnd, offscreenY, reducedMotion, translateY]);

  const finishClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const dismissWithHaptic = useCallback(() => {
    glassHaptic.light();
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closing.get()) return;
    closing.set(true);
    glassHaptic.light();
    translateY.set(
      withTiming(
        offscreenY,
        { duration: reducedMotion ? 120 : 190 },
        (finished) => {
          if (finished) scheduleOnRN(finishClose);
        },
      ),
    );
  }, [closing, finishClose, offscreenY, reducedMotion, translateY]);

  const headerSwipe = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(10)
        .failOffsetX([-24, 24])
        .onBegin(() => {
          cancelAnimation(translateY);
          closing.set(false);
          didEnd.set(false);
          startY.set(translateY.get());
        })
        .onUpdate((e) => {
          const next = startY.get() + e.translationY;
          translateY.set(next >= 0 ? next : next * 0.14);
        })
        .onEnd((e) => {
          didEnd.set(true);
          if (translateY.get() > 100 || e.velocityY > 600) {
            closing.set(true);
            translateY.set(
              reducedMotion
                ? withTiming(offscreenY, { duration: 130 }, (finished) => {
                    if (finished) scheduleOnRN(dismissWithHaptic);
                  })
                : withSpring(
                    offscreenY,
                    {
                      velocity: Math.max(e.velocityY, 600),
                      damping: 30,
                      stiffness: 320,
                      mass: 0.75,
                      overshootClamping: true,
                    },
                    (finished) => {
                      if (finished) scheduleOnRN(dismissWithHaptic);
                    },
                  ),
            );
          } else {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 130 })
                : withSpring(0, { velocity: e.velocityY, damping: 24, stiffness: 320, mass: 0.85 }),
            );
          }
        })
        .onFinalize(() => {
          if (!didEnd.get() && !closing.get() && translateY.get() !== 0) {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 130 })
                : withSpring(0, { damping: 24, stiffness: 320, mass: 0.85 }),
            );
          }
        }),
    [closing, didEnd, dismissWithHaptic, offscreenY, reducedMotion, startY, translateY],
  );

  const scrimAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, 420], [1, 0], Extrapolation.CLAMP),
  }));

  const modalAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  if (!page) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={requestClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, scrimAnimStyle]} />
        <Animated.View style={[{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }, modalAnimStyle]}>
          <GestureDetector gesture={headerSwipe}>
            <View collapsable={false} style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
              <GlassSurface style={styles.head}>
                <IconBtn icon="close" sf="xmark" label="Fechar" onPress={requestClose} />
                <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', flex: 1 }} numberOfLines={1}>{page.title}</Text>
                {onCopy ? <IconBtn icon="link-outline" sf="link" label="Copiar link público" onPress={onCopy} /> : null}
                <IconBtn icon="refresh" sf="arrow.clockwise" label="Recarregar prévia" onPress={onReload} />
              </GlassSurface>
            </View>
          </GestureDetector>
          <PagePreview page={page} rev={rev} onData={onData} style={{ borderRadius: 0, borderWidth: 0 }} />
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999 },
});
