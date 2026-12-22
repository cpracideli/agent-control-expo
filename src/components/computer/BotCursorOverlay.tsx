// Seta do bot + pílula com nome + selo da ação e ondas de clique, posicionadas sobre o canvas do viewer.
// Coordenadas: rect vem do viewer em px CSS da WebView (= dp do RN, initial-scale=1).
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/constants/theme';
import { clipText, type Cursor, type Rect, type Ripple, type Viewport } from '@/lib/computer/api';

type Props = {
  visible: boolean;
  rect: Rect | null;
  fb: { w: number; h: number };
  viewport: Viewport | null;
  cursor: Cursor | null;
  badge: { text: string; sensitive: boolean } | null;
  ripples: Ripple[];
};

export default function BotCursorOverlay({ visible, rect, fb, viewport, cursor, badge, ripples }: Props) {
  const t = useTheme();
  if (!visible || !rect || rect.width <= 0 || rect.height <= 0) return null;
  if (!cursor && !ripples.length) return null;
  const refW = cursor?.w || fb?.w || 1280;
  const refH = cursor?.h || fb?.h || 800;
  const vpX = viewport && viewport.w > 0 ? viewport.x || 0 : 0;
  const vpY = viewport && viewport.h > 0 ? viewport.y || 0 : 0;
  const vpW = viewport && viewport.w > 0 ? viewport.w : refW;
  const vpH = viewport && viewport.h > 0 ? viewport.h : refH;
  const mapX = (x: number) => Math.max(0, Math.min(rect.width, ((x - vpX) / vpW) * rect.width));
  const mapY = (y: number) => Math.max(0, Math.min(rect.height, ((y - vpY) / vpH) * rect.height));
  const tx = cursor ? mapX(cursor.x) : 0;
  const ty = cursor ? mapY(cursor.y) : 0;
  const flipX = tx > rect.width - 190;
  const flipY = ty > rect.height - 76;

  return (
    <View pointerEvents="none" style={[s.layer, { left: rect.left, top: rect.top, width: rect.width, height: rect.height }]}>
      {ripples.map((r) => (
        <RippleView key={r.id} x={mapX(r.xNorm * refW)} y={mapY(r.yNorm * refH)} dbl={r.dbl} color={r.right ? t.warn : t.accent} />
      ))}
      {cursor ? (
        <CursorNode x={tx} y={ty}>
          <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
            <Path d="M2.2 1.8L20.4 10.2C21.2 10.6 21.1 11.7 20.2 11.9L12.7 13.7L9.3 20.8C8.9 21.6 7.7 21.4 7.5 20.5L2.2 1.8Z" fill={t.accent} stroke="#ffffff" strokeWidth={1.9} strokeLinejoin="round" />
          </Svg>
          {(cursor.botName || badge?.text) ? (
            <View style={[s.tags, flipX ? { right: 18, alignItems: 'flex-end' } : { left: 18 }, flipY ? { bottom: 18 } : { top: 16 }]}>
              {cursor.botName ? (
                <Text style={[s.pill, { backgroundColor: t.accent, color: t.accentText }]} numberOfLines={1}>
                  {clipText(cursor.botName, 20)}
                </Text>
              ) : null}
              {badge?.text ? (
                <Text style={[s.badge, badge.sensitive && s.badgeSensitive]} numberOfLines={1}>
                  {badge.text}
                </Text>
              ) : null}
            </View>
          ) : null}
        </CursorNode>
      ) : null}
    </View>
  );
}

// Seta desliza suavemente até a nova posição (como o transition do CSS do web).
function CursorNode({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  const pos = useRef(new Animated.ValueXY({ x, y })).current;
  useEffect(() => {
    Animated.timing(pos, { toValue: { x, y }, duration: 220, useNativeDriver: true }).start();
  }, [x, y, pos]);
  return <Animated.View style={[s.node, { transform: pos.getTranslateTransform() }]}>{children}</Animated.View>;
}

function RippleView({ x, y, dbl, color }: { x: number; y: number; dbl: boolean; color: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: dbl ? 640 : 440, useNativeDriver: true }).start();
  }, [a, dbl]);
  const ring = (delay: number) => {
    const t = delay ? [0, 0.35, 1] : [0, 0.001, 1];
    const opacity = a.interpolate({ inputRange: t, outputRange: [0.9, 0.9, 0] });
    const scale = a.interpolate({ inputRange: t, outputRange: [0.3, 0.3, 1.6] });
    return (
      <Animated.View style={[s.ring, { borderColor: color, opacity, transform: [{ scale }] }]} />
    );
  };
  return (
    <View style={[s.ripple, { transform: [{ translateX: x }, { translateY: y }] }]}>
      {ring(0)}
      {dbl ? ring(1) : null}
    </View>
  );
}

const s = StyleSheet.create({
  layer: { position: 'absolute', overflow: 'hidden' },
  node: { position: 'absolute', left: -2, top: -2 },
  tags: { position: 'absolute', gap: 3 },
  pill: { fontSize: 11, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', alignSelf: 'flex-start' },
  badge: { backgroundColor: 'rgba(28,28,30,0.9)', color: '#ffffff', fontSize: 11, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, overflow: 'hidden', maxWidth: 200, alignSelf: 'flex-start' },
  badgeSensitive: { backgroundColor: 'rgba(120,53,15,0.95)', color: '#fde68a' },
  ripple: { position: 'absolute', left: -18, top: -18, width: 36, height: 36 },
  ring: { position: 'absolute', left: 0, top: 0, width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
});
