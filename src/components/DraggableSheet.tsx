// Folha inferior (bottom sheet) unificada com gestos 1:1 na UI thread, física spring interruptível e haptics.
import React, { useCallback, useEffect, useMemo } from 'react';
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
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 650;
const RUBBER_BAND_FACTOR = 0.16;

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

  const sheetBottom = Math.min(Math.max(insets.bottom, 20), 34);
  const offscreenY = Math.max(Math.min(winHeight * 0.85, 760), 480);

  const translateY = useSharedValue(offscreenY);
  const startY = useSharedValue(0);
  const sheetHeight = useSharedValue(offscreenY);
  const scrollOffsetY = useSharedValue(0);
  const bodyDragging = useSharedValue(false);
  const closing = useSharedValue(false);
  const headerDidEnd = useSharedValue(false);
  const bodyDidEnd = useSharedValue(false);

  const triggerCloseHaptic = useCallback(() => {
    haptic.light();
  }, []);

  const finishClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const animateClose = useCallback(
    (withHaptic = true) => {
      if (closing.value) return;
      closing.value = true;
      if (withHaptic) haptic.light();
      const target = Math.max(sheetHeight.value, 420) + 48;
      translateY.value = withTiming(
        target,
        { duration: reducedMotion ? 120 : 190 },
        (finished) => {
          if (finished) {
            runOnJS(finishClose)();
          }
        },
      );
    },
    [closing, finishClose, reducedMotion, sheetHeight, translateY],
  );

  useEffect(() => {
    if (!visible) return;
    closing.value = false;
    headerDidEnd.value = false;
    bodyDidEnd.value = false;
    scrollOffsetY.value = 0;
    bodyDragging.value = false;
    cancelAnimation(translateY);
    translateY.value = reducedMotion ? 24 : offscreenY;
    translateY.value = reducedMotion
      ? withTiming(0, { duration: 150 })
      : withSpring(0, OPEN_SPRING);
  }, [visible, reducedMotion, offscreenY, closing, headerDidEnd, bodyDidEnd, scrollOffsetY, bodyDragging, translateY]);

  const headerPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-5, 5])
        .failOffsetX([-28, 28])
        .onBegin(() => {
          cancelAnimation(translateY);
          closing.value = false;
          headerDidEnd.value = false;
          startY.value = translateY.value;
        })
        .onUpdate((e) => {
          const next = startY.value + e.translationY;
          translateY.value = next >= 0 ? next : next * RUBBER_BAND_FACTOR;
        })
        .onEnd((e) => {
          headerDidEnd.value = true;
          const shouldClose = translateY.value > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY;
          if (shouldClose) {
            closing.value = true;
            runOnJS(triggerCloseHaptic)();
            const target = Math.max(sheetHeight.value, 420) + 60;
            if (reducedMotion) {
              translateY.value = withTiming(target, { duration: 130 }, (finished) => {
                if (finished) runOnJS(finishClose)();
              });
            } else {
              translateY.value = withSpring(
                target,
                {
                  velocity: Math.max(e.velocityY, 600),
                  damping: 30,
                  stiffness: 320,
                  mass: 0.75,
                  overshootClamping: true,
                },
                (finished) => {
                  if (finished) runOnJS(finishClose)();
                },
              );
            }
          } else {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 140 })
              : withSpring(0, { ...SNAP_BACK_SPRING, velocity: e.velocityY });
          }
        })
        .onFinalize(() => {
          if (!headerDidEnd.value && !closing.value && translateY.value !== 0) {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 140 })
              : withSpring(0, SNAP_BACK_SPRING);
          }
        }),
    [closing, finishClose, headerDidEnd, reducedMotion, sheetHeight, startY, translateY, triggerCloseHaptic],
  );

  // Gesto no corpo quando não há conflito com scroll (ou quando ScrollView interno está no topo no nativo).
  const bodyPan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(dragBody || (scroll && Platform.OS !== 'web'))
        .activeOffsetY(12)
        .failOffsetX([-24, 24])
        .onBegin(() => {
          bodyDragging.value = false;
          bodyDidEnd.value = false;
          if (!scroll || scrollOffsetY.value <= 1) {
            cancelAnimation(translateY);
            closing.value = false;
            startY.value = translateY.value;
          }
        })
        .onUpdate((e) => {
          if (scroll && !bodyDragging.value) {
            if (scrollOffsetY.value > 1 || e.translationY <= 0) return;
            bodyDragging.value = true;
            startY.value = translateY.value - e.translationY;
          }
          const next = startY.value + e.translationY;
          if (next >= 0) {
            translateY.value = next;
          } else if (dragBody && !scroll) {
            translateY.value = next * RUBBER_BAND_FACTOR;
          } else {
            translateY.value = 0;
          }
        })
        .onEnd((e) => {
          if (scroll && !bodyDragging.value) return;
          bodyDidEnd.value = true;
          bodyDragging.value = false;
          const shouldClose = translateY.value > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY;
          if (shouldClose) {
            closing.value = true;
            runOnJS(triggerCloseHaptic)();
            const target = Math.max(sheetHeight.value, 420) + 60;
            if (reducedMotion) {
              translateY.value = withTiming(target, { duration: 130 }, (finished) => {
                if (finished) runOnJS(finishClose)();
              });
            } else {
              translateY.value = withSpring(
                target,
                {
                  velocity: Math.max(e.velocityY, 600),
                  damping: 30,
                  stiffness: 320,
                  mass: 0.75,
                  overshootClamping: true,
                },
                (finished) => {
                  if (finished) runOnJS(finishClose)();
                },
              );
            }
          } else if (translateY.value !== 0) {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 140 })
              : withSpring(0, { ...SNAP_BACK_SPRING, velocity: e.velocityY });
          }
        })
        .onFinalize(() => {
          bodyDragging.value = false;
          if (!bodyDidEnd.value && !closing.value && translateY.value !== 0) {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 140 })
              : withSpring(0, SNAP_BACK_SPRING);
          }
        }),
    [
      bodyDidEnd,
      bodyDragging,
      closing,
      dragBody,
      finishClose,
      reducedMotion,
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

  const onBodyScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetY.value = e.nativeEvent.contentOffset.y;
    },
    [scrollOffsetY],
  );

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.value, [0, 360], [1, 0], Extrapolation.CLAMP),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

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
              onPress={() => animateClose(true)}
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

  const bodyNode = scroll ? (
    Platform.OS !== 'web' ? (
      <GestureDetector gesture={scrollSimultaneous}>
        <ScrollView
          bounces={false}
          overScrollMode="never"
          onScroll={onBodyScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            { padding: 16, gap: 10, paddingBottom: sheetBottom + 16 },
            contentContainerStyle,
          ]}
        >
          {children}
        </ScrollView>
      </GestureDetector>
    ) : (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          { padding: 16, gap: 10, paddingBottom: sheetBottom + 16 },
          contentContainerStyle,
        ]}
      >
        {children}
      </ScrollView>
    )
  ) : dragBody ? (
    <GestureDetector gesture={bodyPan}>
      <Animated.View collapsable={false} style={[bodyStyle ?? st.flexBody]}>{children}</Animated.View>
    </GestureDetector>
  ) : (
    <View style={bodyStyle ?? st.flexBody}>{children}</View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={() => animateClose(false)}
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
              onPress={() => animateClose(true)}
              accessibilityLabel="Fechar"
            />
          </Animated.View>

          <Animated.View
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (h > 0) sheetHeight.value = h;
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
