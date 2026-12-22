/* eslint-disable react-hooks/immutability, react-hooks/refs -- shared values do Reanimated são mutados em worklets por design */
// Grafo de execução (esquerda→direita) — porte do TraceGraph SVG de pages/TraceFlow.jsx.
// Arestas em react-native-svg; nós como Views nativas posicionadas pelo mesmo layout determinístico
// (computeGraphLayout). Pan = rolagem nos dois eixos; zoom pelos botões (−, +, ajustar, focar ao vivo).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSwipeDown } from '@/components/SwipeDownDismiss';
import { SPRING_UI } from '@/lib/motion';
import { scheduleOnRN } from 'react-native-worklets';
import { useInTab } from '@/components/TabScreenWrap';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Empty, IconBtn, mono } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { STATUS_LABEL, computeGraphLayout, formatDur, spanDuration, spanKindMeta } from '@/lib/command/traceTree';
import { BotMap, graphNodeTitle, spanDisplayName, spanNodeColor, stripEmoji } from './common';

type Props = {
  detailId: string; spans: any[]; edges: any[]; botMap: BotMap; selectedSpanId: string | null;
  onSelectSpan: (id: string | null) => void; now: number; compact: boolean; onToggleCompact?: () => void; expandedKey?: string;
  full?: boolean; onCloseFull?: () => void; dismissPan?: ReturnType<typeof Gesture.Pan>;
};

const MAX_SVG = 4096;

function MaybePan({ gesture, children }: { gesture?: ReturnType<typeof Gesture.Pan>; children: React.ReactElement }) {
  if (!gesture) return children;
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}

/** Tela cheia que sobe com mola e fecha arrastando a barra de ferramentas para baixo (1:1). */
function FullScreenSheet({ onClose, children }: { onClose: () => void; children: (pan: ReturnType<typeof Gesture.Pan>) => React.ReactNode }) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const { pan, anim, y } = useSwipeDown(onClose);
  useEffect(() => {
    y.set(reduce ? 0 : height);
    if (!reduce) y.set(withSpring(0, SPRING_UI));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Reanimated.View style={[{ flex: 1, backgroundColor: t.bg, overflow: 'hidden' }, anim]}>{children(pan)}</Reanimated.View>
    </GestureHandlerRootView>
  );
}

function Halo({ w, h, rx }: { w: number; h: number; rx: number }) {
  const t = useTheme();
  const [a] = useState(() => new Animated.Value(0.25));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.9, duration: 800, useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.25, duration: 800, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -4, top: -4, width: w + 8, height: h + 8, borderRadius: rx + 3, borderWidth: 2, borderColor: t.ok, opacity: a }} />;
}

export default function TraceGraph({ detailId, spans, edges, botMap, selectedSpanId, onSelectSpan, now, compact, onToggleCompact, expandedKey = '', full = false, onCloseFull, dismissPan }: Props) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const inTab = useInTab();
  const { width: winW } = useWindowDimensions();
  const [fullOpen, setFullOpen] = useState(false);
  // Reserva espaço para o toolbar flutuante (topo) e para a barra de abas NativeTabs (base), para o último nó rolar acima dela.
  const padT = full ? insets.top + 56 : 56;
  const padB = full ? insets.bottom + 24 : (inTab && Platform.OS === 'ios' ? Math.max(insets.bottom, 84) + 24 : Math.max(insets.bottom, 0) + 24);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [k, setK] = useState(1);
  const vRef = useRef<any>(null);
  const hRef = useRef<any>(null);

  const layout = useMemo(() => computeGraphLayout(spans || [], edges || [], { compact }), [spans, edges, compact]);
  const liveById = useMemo(() => new Map((spans || []).map((x) => [x.id, x])), [spans]);
  const hasRunning = useMemo(() => (spans || []).some((x) => x.status === 'running'), [spans]);

  const rawEdgeW = Math.max(1, layout.width * k);
  const rawEdgeH = Math.max(1, layout.height * k);
  const edgeCapScale = Math.min(1, MAX_SVG / Math.max(rawEdgeW, rawEdgeH));
  const svgW = Math.max(1, rawEdgeW * edgeCapScale);
  const svgH = Math.max(1, rawEdgeH * edgeCapScale);
  const contentW = Math.max(box.w, rawEdgeW);
  const availH = Math.max(0, box.h - padT - padB);
  const contentH = Math.max(availH, rawEdgeH);
  const offX = (contentW - rawEdgeW) / 2;
  const offY = (contentH - rawEdgeH) / 2;

  const fitToView = useCallback(() => {
    if (!box.w || !layout.nodes.length) { setK(1); return; }
    const pad = 28;
    const sx = (box.w - pad * 2) / Math.max(1, layout.width);
    const sy = (availH - pad * 2) / Math.max(1, layout.height);
    // Igual ao painel (cabe inteiro); se ficaria ilegível, prioriza a largura e o resto rola.
    const both = Math.min(sx, sy);
    const fit = both >= 0.5 ? both : Math.min(sx, 0.75);
    setK(Math.max(0.2, Math.min(1.15, fit)));
    requestAnimationFrame(() => { hRef.current?.scrollTo({ x: 0, animated: false }); vRef.current?.scrollTo({ y: 0, animated: false }); });
  }, [box.w, availH, layout]);

  const lastFit = useRef('');
  const fitKey = `${detailId}|${compact ? 1 : 0}|${expandedKey}|${box.w}x${box.h}`;
  useEffect(() => {
    if (!detailId || !box.w) return undefined;
    if (lastFit.current !== fitKey || layout.nodes.length <= 2) {
      lastFit.current = fitKey;
      const raf = requestAnimationFrame(() => fitToView());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [detailId, fitKey, layout.nodes.length, fitToView, box.w]);

  // Pinça: preview 1:1 na UI thread (escala em torno do ponto focal); ao soltar vira k e a rolagem é reajustada.
  const sc = useSharedValue(1);
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const scX = useSharedValue(0);
  const scY = useSharedValue(0);
  const kSv = useSharedValue(1);
  const cwSv = useSharedValue(0);
  const chSv = useSharedValue(0);
  useEffect(() => { kSv.value = k; }, [k, kSv]);
  useEffect(() => { cwSv.value = contentW; chSv.value = contentH; }, [contentW, contentH, cwSv, chSv]);
  const commitPinch = useCallback((s: number, focX: number, focY: number, ox: number, oy: number) => {
    const nk = Math.max(0.15, Math.min(2.2, k * s));
    const r = nk / k;
    setK(nk);
    requestAnimationFrame(() => {
      hRef.current?.scrollTo({ x: Math.max(0, (ox + focX) * r - focX), animated: false });
      vRef.current?.scrollTo({ y: Math.max(0, (oy + focY) * r - focY), animated: false });
    });
  }, [k]);
  React.useLayoutEffect(() => { sc.value = 1; }, [k, sc]);
  const pinch = useMemo(() => Gesture.Pinch()
    .onStart((e) => {
      fx.value = e.focalX; fy.value = e.focalY;
      scheduleOnRN(haptic.light);
    })
    .onUpdate((e) => {
      sc.value = Math.max(0.15 / kSv.value, Math.min(2.2 / kSv.value, e.scale));
    })
    .onEnd(() => {
      const s = sc.value;
      if (s !== 1) scheduleOnRN(commitPinch, s, fx.value, fy.value, scX.value, scY.value);
    }), [commitPinch, sc, fx, fy, scX, scY, kSv]);
  const pinchStyle = useAnimatedStyle(() => {
    const px = fx.value + scX.value;
    const py = fy.value + scY.value - padT;
    return { transform: [
      { translateX: (px - cwSv.value / 2) * (1 - sc.value) },
      { translateY: (py - chSv.value / 2) * (1 - sc.value) },
      { scale: sc.value },
    ] };
  });

  const zoom = (f: number) => setK((v) => Math.max(0.15, Math.min(2.2, v * f)));

  const focusRunning = () => {
    const n = layout.nodes.find((x: any) => liveById.get(x.id)?.status === 'running') || layout.nodes[layout.nodes.length - 1];
    if (!n) return;
    const kk = Math.max(0.85, Math.min(1.2, k));
    setK(kk);
    const cW = Math.max(box.w, layout.width * kk);
    const cH = Math.max(availH, layout.height * kk);
    const cx = (cW - layout.width * kk) / 2 + (n.x - layout.minX + n.w / 2) * kk;
    const cy = (cH - layout.height * kk) / 2 + (n.y - layout.minY + n.h / 2) * kk;
    requestAnimationFrame(() => {
      hRef.current?.scrollTo({ x: Math.max(0, cx - box.w / 2), animated: true });
      vRef.current?.scrollTo({ y: Math.max(0, cy - availH / 2), animated: true });
    });
  };

  if (!layout.nodes.length) {
    return <View style={{ padding: 24 }}><Empty icon="git-network-outline" tone="muted" title="Sem spans" text="Nenhum span registrado neste trace." /></View>;
  }

  const bgW = Math.min(MAX_SVG, Math.max(0, box.w));
  const bgH = Math.min(MAX_SVG, Math.max(0, box.h));

  return (
    <View style={{ flex: 1 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (width !== box.w || height !== box.h) setBox({ w: width, h: height }); }}>
      {bgW > 0 && bgH > 0 ? (
        <Svg width={bgW} height={bgH} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern id="tr-dots" width={24} height={24} patternUnits="userSpaceOnUse">
              <Circle cx={1} cy={1} r={1} fill={t.border} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#tr-dots)" />
        </Svg>
      ) : null}
      <GestureDetector gesture={pinch}>
      <ScrollView ref={vRef} style={{ flex: 1 }} contentContainerStyle={{ minHeight: contentH, paddingTop: padT, paddingBottom: padB }} nestedScrollEnabled
        scrollEventThrottle={16} onScroll={(e) => { scY.value = e.nativeEvent.contentOffset.y; }}>
        <ScrollView ref={hRef} horizontal nestedScrollEnabled contentContainerStyle={{ minWidth: contentW }} showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16} onScroll={(e) => { scX.value = e.nativeEvent.contentOffset.x; }}>
          <Reanimated.View style={pinchStyle}>
          <Pressable onPress={() => onSelectSpan(null)} style={{ width: contentW, height: contentH }}>
            <Svg
              width={svgW}
              height={svgH}
              viewBox={`${layout.minX} ${layout.minY} ${layout.width} ${layout.height}`}
              style={{
                position: 'absolute',
                left: offX,
                top: offY,
                ...(edgeCapScale < 1
                  ? { transformOrigin: 'top left', transform: [{ scale: 1 / edgeCapScale }] }
                  : {}),
              }}
            >
              {layout.edges.map((e: any) => {
                const target = liveById.get(e.to);
                const run = target?.status === 'running';
                const err = target?.status === 'error';
                const hot = Boolean(selectedSpanId && (e.from === selectedSpanId || e.to === selectedSpanId));
                const stroke = err ? t.danger : run ? t.ok : hot ? t.accent : (e.kind === 'delegation' ? spanKindMeta('delegation').color : t.sep);
                return <Path key={e.id} d={e.d} fill="none" stroke={stroke} strokeWidth={hot ? 2.4 : run ? 2 : 1.5} strokeDasharray={e.dashed || run ? (run ? '6 4' : '5 4') : undefined} />;
              })}
            </Svg>
            <View pointerEvents="box-none" style={{ position: 'absolute', left: offX, top: offY, width: layout.width, height: layout.height, transformOrigin: 'top left', transform: [{ scale: k }] }}>
              {layout.nodes.map((n: any) => (
                <GraphNode key={n.id} n={n} sp={liveById.get(n.id) || n.span} liveById={liveById} minX={layout.minX} minY={layout.minY}
                  botMap={botMap} now={now} compact={compact} selected={selectedSpanId === n.id} onPress={() => onSelectSpan(n.id)} />
              ))}
            </View>
          </Pressable>
          </Reanimated.View>
        </ScrollView>
      </ScrollView>
      </GestureDetector>

      <MaybePan gesture={full ? dismissPan : undefined}>
      <GlassSurface style={[s.controls, { top: full ? insets.top + 8 : 10 }]}>
        {onToggleCompact ? (
          <Pressable
            onPress={() => {
              haptic.selection();
              onToggleCompact();
            }}
            accessibilityState={{ selected: compact }}
            style={[s.compactBtn, { backgroundColor: compact ? t.accent : t.sunken }]}
          >
            <NativeIcon
              sf={compact ? 'arrow.up.left.and.arrow.down.right' : 'arrow.down.right.and.arrow.up.left'}
              fallback={compact ? 'expand-outline' : 'contract-outline'}
              size={13}
              color={compact ? t.accentText : t.text}
            />
            <Text style={{ color: compact ? t.accentText : t.text, fontSize: 12, fontWeight: '700' }}>
              {winW >= 420 ? (compact ? 'Compacto' : 'Compactar') : ''}
            </Text>
          </Pressable>
        ) : null}
        <IconBtn icon="remove" sf="minus" size={16} label="Reduzir zoom" onPress={() => zoom(0.8)} />
        <IconBtn icon="add" sf="plus" size={16} label="Ampliar zoom" onPress={() => zoom(1.25)} />
        <IconBtn icon="scan-outline" sf="viewfinder" size={16} label="Ajustar à tela" onPress={fitToView} />
        <IconBtn icon="locate-outline" sf="scope" size={16} label="Focar nó em execução" disabled={!hasRunning} onPress={focusRunning} />
        <IconBtn icon={full ? 'close' : 'expand-outline'} sf={full ? 'xmark' : 'arrow.up.left.and.arrow.down.right'} size={16}
          label={full ? 'Fechar tela cheia' : 'Tela cheia'} onPress={() => { haptic.light(); if (full) onCloseFull?.(); else setFullOpen(true); }} />
      </GlassSurface>
      </MaybePan>
      {!full && fullOpen ? (
        <Modal visible transparent animationType="none" onRequestClose={() => setFullOpen(false)} statusBarTranslucent>
          <FullScreenSheet onClose={() => setFullOpen(false)}>
            {(dismissPan) => (
              <TraceGraph detailId={detailId} spans={spans} edges={edges} botMap={botMap} selectedSpanId={selectedSpanId}
                onSelectSpan={(id) => { if (id) setFullOpen(false); onSelectSpan(id); }} now={now} compact={compact} onToggleCompact={onToggleCompact} expandedKey={expandedKey}
                full onCloseFull={() => setFullOpen(false)} dismissPan={dismissPan} />
            )}
          </FullScreenSheet>
        </Modal>
      ) : null}
    </View>
  );
}

function GraphNode({ n, sp, liveById, minX, minY, botMap, now, compact, selected, onPress }: {
  n: any; sp: any; liveById: Map<string, any>; minX: number; minY: number; botMap: BotMap; now: number; compact: boolean; selected: boolean; onPress: () => void;
}) {
  const t = useTheme();
  const parent = sp.parentSpanId ? liveById.get(sp.parentSpanId) : null;
  const meta = spanKindMeta(sp.kind);
  const isErr = sp.status === 'error';
  const isRun = sp.status === 'running';
  const color = spanNodeColor(sp, botMap, t);
  const dur = formatDur(spanDuration(sp, now));
  const title = spanDisplayName(sp, botMap);
  const kindTag = n.isRoot && sp.kind === 'run' ? meta.rootLabel || meta.label : meta.label;
  const isGroup = Boolean(sp.isToolGroup);
  let subtitle = '';
  if (sp.kind === 'delegation') subtitle = `${parent?.botName || parent?.bot || 'origem'} → ${sp.botName || sp.bot || sp.name || 'destino'}`;
  else if (sp.kind !== 'tool') subtitle = sp.model || sp.name || (sp.bot && sp.bot !== title ? sp.bot : '');
  const aria = isGroup ? `Grupo de ${sp.toolCount} tools, ${STATUS_LABEL[sp.status] || sp.status} em ${dur}` : `${kindTag} ${title}, ${STATUS_LABEL[sp.status] || sp.status} em ${dur}`;
  const fs = compact ? { kind: 9.5, title: 11.5, sub: 9.5 } : { kind: 10.5, title: 12.5, sub: 10.5 };
  const pad = compact ? 9 : 12;
  const avBot = !isGroup && sp.kind !== 'tool' && sp.bot ? botMap.get(sp.bot) : null;
  const g = graphNodeTitle(sp, title);

  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={aria}
      accessibilityState={{ selected }}
      style={{ position: 'absolute', left: n.x - minX, top: n.y - minY, width: n.w, height: n.h }}
    >
      {isRun ? <Halo w={n.w} h={n.h} rx={n.rx} /> : null}
      {isGroup ? (
        <>
          <View style={[s.stack, { backgroundColor: t.cardAlt, borderColor: t.border, left: 4, top: 4, width: n.w, height: n.h, borderRadius: n.rx }]} />
          <View style={[s.stack, { backgroundColor: t.cardAlt, borderColor: t.border, left: 2, top: 2, width: n.w, height: n.h, borderRadius: n.rx }]} />
        </>
      ) : null}
      <View
        style={[
          s.node,
          {
            backgroundColor: t.card,
            borderColor: selected ? t.accent : isErr ? t.danger : t.border,
            borderWidth: selected ? 2 : 1,
            width: n.w,
            height: n.h,
            borderRadius: n.rx,
            paddingLeft: pad,
            paddingRight: compact ? 7 : 9,
          },
        ]}
      >
        <View style={[s.bar, { backgroundColor: color }]} />
        <View style={s.line}>
          <Text style={[s.kind, { color: isErr ? t.danger : t.muted, fontSize: fs.kind }]} numberOfLines={1}>
            {isGroup ? sp.label : sp.kind === 'tool' ? (isErr ? 'Erro · Tool' : 'Tool') : (isErr ? `Erro · ${kindTag}` : kindTag)}
          </Text>
          <Text style={[s.dur, { color: isRun ? t.ok : t.muted, fontSize: fs.kind }]}>{dur}</Text>
        </View>
        {isGroup ? (
          <Text style={[s.sub, { color: t.muted, fontSize: fs.sub, fontFamily: mono }]} numberOfLines={1}>{sp.summary || ''}</Text>
        ) : sp.kind === 'tool' ? (
          <Text style={[s.title, { color: t.text, fontSize: fs.title, fontFamily: mono }]} numberOfLines={1}>{title}</Text>
        ) : (
          <>
            <View style={s.line}>
              {avBot ? <BotAvatar bot={avBot} size={compact ? 14 : 16} /> : null}
              <Text style={[s.title, { color: t.text, fontSize: fs.title, flex: 1 }]} numberOfLines={1}>{g.text}</Text>
              {g.prov ? <Text style={[s.sub, { color: t.muted, fontSize: fs.sub - 0.5 }]} numberOfLines={1}>{g.prov}</Text> : null}
            </View>
            {subtitle ? <Text style={[s.sub, { color: t.muted, fontSize: fs.sub }]} numberOfLines={1}>{stripEmoji(subtitle)}</Text> : null}
          </>
        )}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  controls: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 4 },
  compactBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, marginRight: 2 },
  node: { overflow: 'hidden', justifyContent: 'center', gap: 2 },
  stack: { position: 'absolute', borderWidth: 1 },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  kind: { fontWeight: '700', flex: 1, textTransform: 'uppercase', letterSpacing: 0.3 },
  dur: { fontFamily: mono },
  title: { fontWeight: '600' },
  sub: {},
});
