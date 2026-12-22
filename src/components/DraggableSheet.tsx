// Folha inferior (bottom sheet) unificada com gestos 1:1 na UI thread, física spring interruptível e haptics.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
  ScrollView as RNGHScrollView,
} from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { clampRubber, project } from '@/lib/motion';
import { NativeIcon, haptic } from '@/components/glass';

const AnimatedRNGHScrollView = Animated.createAnimatedComponent(RNGHScrollView);

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 650;

const OPEN_SPRING = {
  damping: 26,
  stiffness: 320,
  mass: 0.85,
};

const SNAP_BACK_SPRING = {
  damping: 24,
  stiffness: 320,
  mass: 0.85,
};

export type DraggableSheetProps = {
  visible: boolean;
  onClose: () => void;
  beforeClose?: () => boolean | Promise<boolean>;
  disableBodySwipe?: boolean;
  onDismiss?: () => void;
  title?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  full?: boolean;
  fullHeight?: `${number}%`;
  maxHeight?: `${number}%`;
  borderRadius?: number;
  closeSize?: number;
  dragBody?: boolean;
  sheetStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  bodyStyle?: StyleProp<ViewStyle>;
  showCloseWithoutTitle?: boolean;
};

export function DraggableSheet({
  visible,
  onClose,
  beforeClose,
  disableBodySwipe = false,
  onDismiss,
  title,
  right,
  children,
  scroll = true,
  full = false,
  fullHeight = '88%',
  maxHeight = '92%',
  borderRadius = 28,
  closeSize = 28,
  dragBody = false,
  sheetStyle,
  contentContainerStyle,
  bodyStyle,
  showCloseWithoutTitle = false,
}: DraggableSheetProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height: winHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) {
    setMounted(true);
  }

  const sheetBottom = Math.min(Math.max(insets.bottom, 20), 34);
  const offscreenY = Math.max(Math.min(winHeight * 0.85, 760), 480);

  const offscreenYRef = useRef(offscreenY);
  const onDismissRef = useRef(onDismiss);
  const dismissedRef = useRef(false);

  useEffect(() => {
    offscreenYRef.current = offscreenY;
  }, [offscreenY]);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  const translateY = useSharedValue(offscreenY);
  const startY = useSharedValue(0);
  const sheetHeight = useSharedValue(offscreenY);
  const scrollOffsetY = useSharedValue(0);
  const bodyDragging = useSharedValue(false);
  const closing = useSharedValue(false);
  const checkingGuard = useSharedValue(false);
  const headerDidEnd = useSharedValue(false);
  const bodyDidEnd = useSharedValue(false);

  const hasBeforeClose = Boolean(beforeClose);

  const emitDismissOnce = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    setMounted(false);
    onDismissRef.current?.();
  }, []);

  const triggerCloseHaptic = useCallback(() => {
    haptic.light();
  }, []);

  const finishClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const snapBack = useCallback(() => {
    closing.set(false);
    translateY.set(
      reducedMotion ? withTiming(0, { duration: 140 }) : withSpring(0, SNAP_BACK_SPRING),
    );
  }, [closing, reducedMotion, translateY]);

  const runCloseAnimation = useCallback(
    (withHaptic = true, velocityY?: number) => {
      closing.set(true);
      if (withHaptic) haptic.light();
      const target = Math.max(sheetHeight.get(), 420) + 60;
      if (reducedMotion || velocityY === undefined) {
        translateY.set(
          withTiming(
            target,
            { duration: reducedMotion ? 120 : 190 },
            (finished) => {
              if (finished) scheduleOnRN(finishClose);
            },
          ),
        );
      } else {
        translateY.set(
          withSpring(
            target,
            {
              velocity: Math.max(velocityY, 600),
              damping: 30,
              stiffness: 320,
              mass: 0.75,
              overshootClamping: true,
            },
            (finished) => {
              if (finished) scheduleOnRN(finishClose);
            },
          ),
        );
      }
    },
    [closing, finishClose, reducedMotion, sheetHeight, translateY],
  );

  const requestClose = useCallback(
    async (withHaptic = true, velocityY?: number, fromGesture = false) => {
      if (checkingGuard.get()) return;
      if (!fromGesture && closing.get()) return;

      if (beforeClose) {
        checkingGuard.set(true);
        closing.set(true);
        try {
          const allowed = await Promise.resolve(beforeClose());
          if (!allowed) {
            snapBack();
            return;
          }
        } catch {
          snapBack();
          return;
        } finally {
          checkingGuard.set(false);
        }
      }

      runCloseAnimation(withHaptic, velocityY);
    },
    [beforeClose, checkingGuard, closing, runCloseAnimation, snapBack],
  );

  const requestCloseFromGesture = useCallback(
    (velocityY: number) => {
      void requestClose(true, velocityY, true);
    },
    [requestClose],
  );

  useEffect(() => {
    if (!visible) return;
    dismissedRef.current = false;
    checkingGuard.set(false);
    closing.set(false);
    headerDidEnd.set(false);
    bodyDidEnd.set(false);
    scrollOffsetY.set(0);
    bodyDragging.set(false);
    cancelAnimation(translateY);
    translateY.set(reducedMotion ? 24 : offscreenYRef.current);
    translateY.set(
      reducedMotion ? withTiming(0, { duration: 150 }) : withSpring(0, OPEN_SPRING),
    );
  }, [
    visible,
    reducedMotion,
    checkingGuard,
    closing,
    headerDidEnd,
    bodyDidEnd,
    scrollOffsetY,
    bodyDragging,
    translateY,
  ]);

  // Garante desmontagem e disparo de onDismiss no Android/Web (e fallback seguro no iOS).
  useEffect(() => {
    if (visible || !mounted) return undefined;
    const delay = Platform.OS === 'ios' ? 350 : 0;
    const id = setTimeout(() => {
      emitDismissOnce();
    }, delay);
    return () => clearTimeout(id);
  }, [visible, mounted, emitDismissOnce]);

  const headerPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-4, 4])
        .failOffsetX([-24, 24])
        .onBegin(() => {
          cancelAnimation(translateY);
          closing.set(false);
          headerDidEnd.set(false);
          startY.set(translateY.get());
        })
        .onUpdate((e) => {
          const next = startY.get() + e.translationY;
          translateY.set(clampRubber(next, 0, Infinity, 160));
        })
        .onEnd((e) => {
          headerDidEnd.set(true);
          const projected = translateY.get() + project(e.velocityY);
          const shouldClose =
            e.velocityY > -200 &&
            (translateY.get() > DISMISS_DISTANCE ||
              e.velocityY > DISMISS_VELOCITY ||
              projected > Math.min(sheetHeight.get() * 0.5, 320));
          if (shouldClose) {
            closing.set(true);
            if (hasBeforeClose) {
              scheduleOnRN(requestCloseFromGesture, e.velocityY);
              return;
            }
            scheduleOnRN(triggerCloseHaptic);
            const target = Math.max(sheetHeight.get(), 420) + 60;
            if (reducedMotion) {
              translateY.set(
                withTiming(target, { duration: 130 }, (finished) => {
                  if (finished) scheduleOnRN(finishClose);
                }),
              );
            } else {
              translateY.set(
                withSpring(
                  target,
                  {
                    velocity: Math.max(e.velocityY, 600),
                    damping: 30,
                    stiffness: 320,
                    mass: 0.75,
                    overshootClamping: true,
                  },
                  (finished) => {
                    if (finished) scheduleOnRN(finishClose);
                  },
                ),
              );
            }
          } else {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 140 })
                : withSpring(0, { ...SNAP_BACK_SPRING, velocity: e.velocityY }),
            );
          }
        })
        .onFinalize(() => {
          if (!headerDidEnd.get() && !closing.get() && translateY.get() !== 0) {
            translateY.set(
              reducedMotion ? withTiming(0, { duration: 140 }) : withSpring(0, SNAP_BACK_SPRING),
            );
          }
        }),
    [
      closing,
      finishClose,
      hasBeforeClose,
      headerDidEnd,
      reducedMotion,
      requestCloseFromGesture,
      sheetHeight,
      startY,
      translateY,
      triggerCloseHaptic,
    ],
  );

  // Gesto no corpo quando não há conflito com scroll (ou quando ScrollView interno está no topo no nativo).
  const bodyPanEnabled = !disableBodySwipe && (dragBody || (scroll && Platform.OS !== 'web'));

  const bodyPan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(bodyPanEnabled)
        .activeOffsetY(6)
        .failOffsetX([-20, 20])
        .onBegin(() => {
          bodyDragging.set(false);
          bodyDidEnd.set(false);
          if (!scroll || scrollOffsetY.get() <= 1) {
            cancelAnimation(translateY);
            closing.set(false);
            startY.set(translateY.get());
          }
        })
        .onUpdate((e) => {
          if (scroll && !bodyDragging.get()) {
            if (scrollOffsetY.get() > 1 || e.translationY <= 0) return;
            bodyDragging.set(true);
            startY.set(translateY.get() - e.translationY);
          }
          const next = startY.get() + e.translationY;
          if (next >= 0) {
            translateY.set(next);
          } else if (dragBody && !scroll) {
            translateY.set(clampRubber(next, 0, Infinity, 160));
          } else {
            translateY.set(0);
          }
        })
        .onEnd((e) => {
          if (scroll && !bodyDragging.get()) return;
          bodyDidEnd.set(true);
          bodyDragging.set(false);
          const projected = translateY.get() + project(e.velocityY);
          const shouldClose =
            e.velocityY > -200 &&
            (translateY.get() > DISMISS_DISTANCE ||
              e.velocityY > DISMISS_VELOCITY ||
              projected > Math.min(sheetHeight.get() * 0.5, 320));
          if (shouldClose) {
            closing.set(true);
            if (hasBeforeClose) {
              scheduleOnRN(requestCloseFromGesture, e.velocityY);
              return;
            }
            scheduleOnRN(triggerCloseHaptic);
            const target = Math.max(sheetHeight.get(), 420) + 60;
            if (reducedMotion) {
              translateY.set(
                withTiming(target, { duration: 130 }, (finished) => {
                  if (finished) scheduleOnRN(finishClose);
                }),
              );
            } else {
              translateY.set(
                withSpring(
                  target,
                  {
                    velocity: Math.max(e.velocityY, 600),
                    damping: 30,
                    stiffness: 320,
                    mass: 0.75,
                    overshootClamping: true,
                  },
                  (finished) => {
                    if (finished) scheduleOnRN(finishClose);
                  },
                ),
              );
            }
          } else if (translateY.get() !== 0) {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 140 })
                : withSpring(0, { ...SNAP_BACK_SPRING, velocity: e.velocityY }),
            );
          }
        })
        .onFinalize(() => {
          bodyDragging.set(false);
          if (!bodyDidEnd.get() && !closing.get() && translateY.get() !== 0) {
            translateY.set(
              reducedMotion ? withTiming(0, { duration: 140 }) : withSpring(0, SNAP_BACK_SPRING),
            );
          }
        }),
    [
      bodyDidEnd,
      bodyDragging,
      bodyPanEnabled,
      closing,
      dragBody,
      finishClose,
      hasBeforeClose,
      reducedMotion,
      requestCloseFromGesture,
      scroll,
      scrollOffsetY,
      sheetHeight,
      startY,
      translateY,
      triggerCloseHaptic,
    ],
  );

  const scrollSimultaneous = useMemo(
    () => Gesture.Simultaneous(bodyPan, Gesture.Native()),
    [bodyPan],
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollOffsetY.set(e.contentOffset.y);
    },
  });

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, Math.max(sheetHeight.get(), 240)], [1, 0], Extrapolation.CLAMP),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  if (!visible && !mounted) {
    return null;
  }

  const hasHeader = Boolean(title || right || showCloseWithoutTitle);

  const handleZone = (
    <GestureDetector gesture={headerPan}>
      <Animated.View collapsable={false} style={[st.handleZone, !hasHeader && st.handleZoneCompact]}>
        <View style={[st.grabber, { backgroundColor: t.sep }]} />
        {hasHeader ? (
          <View style={st.sheetHead}>
            <Text style={[st.sheetTitle, { color: t.text }]} numberOfLines={1}>
              {title ?? ''}
            </Text>
            {right}
            <Pressable
              onPress={() => void requestClose(true)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              style={({ pressed }) => [
                st.closePill,
                {
                  width: closeSize,
                  height: closeSize,
                  borderRadius: closeSize / 2,
                  backgroundColor: t.sunken,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <NativeIcon sf="xmark" fallback="close" size={14} color={t.muted} weight="bold" />
            </Pressable>
          </View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );

  const scrollContentStyle = [
    { padding: 16, gap: 10, paddingBottom: sheetBottom + 16 },
    contentContainerStyle,
  ];

  const bodyNode = scroll ? (
    Platform.OS !== 'web' ? (
      disableBodySwipe ? (
        <AnimatedRNGHScrollView
          bounces={false}
          overScrollMode="never"
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={scrollContentStyle}
        >
          {children}
        </AnimatedRNGHScrollView>
      ) : (
        <GestureDetector gesture={scrollSimultaneous}>
          <AnimatedRNGHScrollView
            bounces={false}
            overScrollMode="never"
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={scrollContentStyle}
          >
            {children}
          </AnimatedRNGHScrollView>
        </GestureDetector>
      )
    ) : (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={scrollContentStyle}
      >
        {children}
      </ScrollView>
    )
  ) : dragBody && !disableBodySwipe ? (
    <GestureDetector gesture={bodyPan}>
      <Animated.View collapsable={false} style={[bodyStyle ?? st.flexBody]}>
        {children}
      </Animated.View>
    </GestureDetector>
  ) : (
    <View style={bodyStyle ?? st.flexBody}>{children}</View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={() => void requestClose(false)}
      onDismiss={emitDismissOnce}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={st.root}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={st.root}
        >
          <Animated.View style={[st.scrim, scrimStyle]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => void requestClose(true)}
              accessibilityLabel="Fechar"
            />
          </Animated.View>

          <Animated.View
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (h > 0) sheetHeight.set(h);
            }}
            style={[
              st.sheet,
              {
                backgroundColor: t.bg,
                borderColor: t.border,
                borderTopLeftRadius: borderRadius,
                borderTopRightRadius: borderRadius,
                maxHeight,
              },
              full && { height: fullHeight },
              sheetStyle,
              sheetAnimStyle,
            ]}
          >
            {handleZone}
            {bodyNode}
            {/* Extensão inferior para impedir faixa preta durante rubber-band para cima */}
            <View pointerEvents="none" style={[st.bottomSkirt, { backgroundColor: t.bg }]} />
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    marginTop: 'auto',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  handleZone: {
    minHeight: 52,
    paddingTop: 8,
    paddingBottom: 2,
  },
  handleZoneCompact: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 14,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 5,
    borderRadius: 999,
    marginBottom: 4,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    gap: 8,
  },
  sheetTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  closePill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexBody: {
    flex: 1,
  },
  bottomSkirt: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -96,
    height: 96,
  },
});
