import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import {
  GlassContainer,
  GlassView,
  isLiquidGlassAvailable,
  type GlassContainerProps,
  type GlassEffectStyleConfig,
  type GlassStyle,
} from 'expo-glass-effect';
import { SymbolView, type SymbolType, type SymbolWeight } from 'expo-symbols';
import type { SFSymbol } from 'sf-symbols-typescript';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/constants/theme';

export type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

function hasNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

export type GlassSurfaceProps = ViewProps & {
  glassEffectStyle?: GlassStyle | GlassEffectStyleConfig;
  isInteractive?: boolean;
  tintColor?: string;
  fallbackBg?: string;
  noBorder?: boolean;
  /** Força claro/escuro (telas sempre escuras, como a ligação). */
  colorScheme?: 'light' | 'dark';
  children?: React.ReactNode;
};

export function GlassSurface({
  glassEffectStyle = 'regular',
  isInteractive = false,
  tintColor,
  fallbackBg,
  noBorder = false,
  colorScheme,
  style,
  children,
  ...rest
}: GlassSurfaceProps) {
  const t = useTheme();

  if (hasNativeLiquidGlass()) {
    return (
      <GlassView
        glassEffectStyle={glassEffectStyle}
        isInteractive={isInteractive}
        tintColor={tintColor}
        colorScheme={colorScheme ?? (t.isDark ? 'dark' : 'light')}
        style={style}
        {...rest}
      >
        {children}
      </GlassView>
    );
  }

  const webBlur =
    Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(20px) saturate(180%)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        } as unknown as ViewStyle)
      : undefined;

  const fallbackStyle: ViewStyle = {
    backgroundColor: fallbackBg ?? t.glassBg,
    borderWidth: noBorder ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.glassBorder,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: t.isDark ? 10 : 8 },
    shadowOpacity: t.isDark ? 0.42 : 0.1,
    shadowRadius: t.isDark ? 20 : 16,
    elevation: 4,
  };

  return (
    <View style={[fallbackStyle, webBlur, style]} {...rest}>
      {children}
    </View>
  );
}

export type GlassGroupProps = GlassContainerProps;

export function GlassGroup({ spacing, style, children, ...rest }: GlassGroupProps) {
  if (hasNativeLiquidGlass()) {
    return (
      <GlassContainer spacing={spacing} style={style} {...rest}>
        {children}
      </GlassContainer>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
}

export type NativeIconProps = {
  sf: SFSymbol;
  fallback: IoniconsName;
  size?: number;
  color?: string;
  weight?: SymbolWeight;
  type?: SymbolType;
  style?: StyleProp<ViewStyle>;
};

export function NativeIcon({
  sf,
  fallback,
  size = 20,
  color,
  weight = 'regular',
  type = 'monochrome',
  style,
}: NativeIconProps) {
  const t = useTheme();
  const tint = color ?? t.text;

  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        name={sf}
        size={size}
        tintColor={tint}
        weight={weight}
        type={type}
        resizeMode="scaleAspectFit"
        style={[{ width: size, height: size }, style]}
        fallback={<Ionicons name={fallback} size={size} color={tint} />}
      />
    );
  }

  return (
    <View style={[styles.iconWrap, { width: size, height: size }, style]}>
      <Ionicons name={fallback} size={size} color={tint} />
    </View>
  );
}

function safeHaptic(fn: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  try {
    fn().catch(() => {});
  } catch {
    // ignora em dispositivos sem suporte
  }
}

export const haptic = {
  light: () => safeHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => safeHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  selection: () => safeHaptic(() => Haptics.selectionAsync()),
  success: () =>
    safeHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () =>
    safeHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () =>
    safeHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
