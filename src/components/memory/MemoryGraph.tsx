/* eslint-disable react-hooks/immutability -- shared values do Reanimated são mutados em worklets por design */
// Grafo navegável das memórias locais (pessoas, projetos, fatos, referências) com react-native-svg.
// O original (MemoryGraph.jsx) já era SVG puro com layout de força em JS — portado 1:1 (lib/memory/graph.ts),
// sem WebView. Arrastar = mover, pinça = zoom, toque no nó = detalhes (+ abrir a memória).
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Card } from '@/components/ui';
import { Md } from '@/components/chat/Md';
import { Chip, ErrorLine, IconBtn, SmallBtn, kitStyles, useOpsStyles } from '@/components/ops/kit';
import { GH, GKey, GNode, GROUPS, GW, labelOf, layoutGraph } from '@/lib/memory/graph';

const EMPTY: any[] = [];
const clampK = (k: number) => Math.max(0.5, Math.min(4, k));

export default function MemoryGraph({ data, onOpen, onGesture }: {
  data: { data: any; loading?: boolean; error: string; reload: () => any };
  onOpen: (file: string) => void;
  onGesture?: (active: boolean) => void; // trava a rolagem do ScrollView pai durante arrastar/pinça
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const items: any[] = Array.isArray(data.data?.items) ? data.data.items : EMPTY;
  const { nodes, E } = useMemo(() => layoutGraph(items), [items]);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hide, setHide] = useState<Partial<Record<GKey, boolean>>>({});
  const [w, setW] = useState(0);
  const [full, setFull] = useState(false);
  const { height: winH } = useWindowDimensions();
  const h = Math.round(Math.min(Math.max(w * 1.15, winH * 0.58), 760));

  const zoom = (m: number) => setView((v) => { const k = clampK(v.k * m); return { k, x: v.x * (k / v.k), y: v.y * (k / v.k) }; });

  const node = nodes.find((n) => n.id === sel);
  const neigh = useMemo(() => {
    const st = new Set<string>();
    if (sel) E.forEach(([a, b]) => {
      if (nodes[a]?.id === sel && nodes[b]) st.add(nodes[b].id);
      if (nodes[b]?.id === sel && nodes[a]) st.add(nodes[a].id);
    });
    return st;
  }, [E, nodes, sel]);

  return (
    <View style={{ gap: 12 }}>
      <ErrorLine error={data.error} onRetry={() => data.reload()} />
      <View style={kitStyles.wrap}>
        {(Object.keys(GROUPS) as GKey[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              haptic.selection();
              setHide((x) => ({ ...x, [k]: !x[k] }));
            }}
            style={({ pressed }) => [
              s.legendPill,
              {
                backgroundColor: t.card,
                borderColor: t.border,
                opacity: hide[k] ? 0.42 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <View style={[s.dot, { backgroundColor: GROUPS[k].color }]} />
            <Text style={{ color: t.text, fontSize: 12.5, fontWeight: '600' }}>
              {GROUPS[k].label} ({nodes.filter((n) => n.g === k).length})
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ position: 'relative' }}>
        <View
          onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
          style={[
            s.canvas,
            {
              height: h || 360,
              borderRadius: t.radius,
              backgroundColor: t.card,
              borderColor: t.border,
            },
          ]}
          accessibilityLabel="Grafo de memória"
        >
          {w ? (
            <GraphCanvas
              w={w} h={h} nodes={nodes} E={E} hide={hide} sel={sel} neigh={neigh}
              view={view} setView={setView} onSelect={setSel} onGesture={onGesture}
            />
          ) : null}
          {!data.data && data.loading && !data.error ? (
            <Text style={[ops.muted, { position: 'absolute', top: 16, left: 16 }]}>Carregando memórias…</Text>
          ) : !items.length && !data.error ? (
            <Text style={[ops.muted, { position: 'absolute', top: 16, left: 16 }]}>Nenhuma memória para exibir no grafo.</Text>
          ) : null}
        </View>

        <GlassSurface isInteractive style={s.floatingControls}>
          <IconBtn icon="remove" sf="minus" label="Reduzir" onPress={() => zoom(0.8)} size={18} />
          <IconBtn icon="add" sf="plus" label="Ampliar" onPress={() => zoom(1.25)} size={18} />
          <IconBtn icon="scan-outline" sf="viewfinder" label="Centralizar" onPress={() => setView({ x: 0, y: 0, k: 1 })} size={18} />
          <IconBtn icon="expand-outline" sf="arrow.up.left.and.arrow.down.right" label="Tela cheia" onPress={() => { haptic.light(); setFull(true); }} size={18} />
        </GlassSurface>
      </View>

      <Modal visible={full} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setFull(false)} statusBarTranslucent>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
          {full ? (
            <FullGraph
              nodes={nodes} E={E} hide={hide} sel={sel} neigh={neigh} node={node}
              view={view} setView={setView} onSelect={setSel} onClose={() => setFull(false)}
              onOpen={(f) => { setFull(false); onOpen(f); }}
            />
          ) : null}
        </GestureHandlerRootView>
      </Modal>

      {node ? (
        <Card style={{ gap: 10 }}>
          <View style={kitStyles.row}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, flex: 1, letterSpacing: -0.2 }} numberOfLines={2}>
              {labelOf(node.item)}
            </Text>
            <View style={[kitStyles.row, { gap: 5 }]}>
              <View style={[s.dot, { backgroundColor: GROUPS[node.g].color }]} />
              <Text style={ops.muted}>{GROUPS[node.g].label}</Text>
            </View>
            <IconBtn icon="close" sf="xmark" label="Fechar" onPress={() => setSel(null)} size={16} />
          </View>
          {node.item?.description ? <Text style={ops.muted}>{node.item.description}</Text> : null}
          {neigh.size > 0 ? (
            <View style={kitStyles.wrap}>
              {[...neigh].map((id) => {
                const nb = nodes.find((n) => n.id === id);
                return nb ? <Chip key={id} label={labelOf(nb.item)} onPress={() => setSel(id)} /> : null;
              })}
            </View>
          ) : null}
          {node.item?.file ? (
            <SmallBtn icon="open-outline" sf="arrow.up.right.square" label="Abrir memória" onPress={() => onOpen(String(node.item.file))} />
          ) : null}
          <Md text={node.item?.body || ''} />
        </Card>
      ) : null}

      <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
        <NativeIcon sf="info.circle" fallback="information-circle-outline" size={14} color={t.muted} style={{ marginTop: 2 }} />
        <Text style={[ops.muted, { flex: 1 }]}>
          {nodes.length} memórias · {E.length} ligações. Toque num nó para ver o conteúdo; arraste para mover e use pinça (ou +/−) para ampliar; o botão de expandir abre em tela cheia.
        </Text>
      </View>
    </View>
  );
}

type CanvasProps = {
  w: number; h: number; nodes: GNode[]; E: [number, number][]; hide: Partial<Record<GKey, boolean>>;
  sel: string | null; neigh: Set<string>;
  view: { x: number; y: number; k: number }; setView: React.Dispatch<React.SetStateAction<{ x: number; y: number; k: number }>>;
  onSelect: (id: string) => void; onGesture?: (active: boolean) => void;
};

// Canvas SVG com pinça + pan 1:1 (Reanimated na UI thread). Durante o gesto só um transform é animado;
// ao soltar o resultado é "commitado" em view (x,y,k) e o SVG é redesenhado nítido, zerando o delta.
function GraphCanvas({ w, h, nodes, E, hide, sel, neigh, view, setView, onSelect, onGesture }: CanvasProps) {
  const t = useTheme();
  const u0 = Math.min(w / GW, h / GH);
  const sx = (x: number) => w / 2 + (x - GW / 2) * u0 * view.k + view.x;
  const sy = (y: number) => h / 2 + (y - GH / 2) * u0 * view.k + view.y;
  const rScale = Math.max(0.7, Math.min(1.8, Math.sqrt(view.k)));

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const sc = useSharedValue(1);
  const kBase = useSharedValue(view.k);
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);

  const commit = useCallback((dx: number, dy: number, s: number) => {
    setView((v) => {
      const k = clampK(v.k * s);
      const r = k / v.k;
      return { k, x: v.x * r + dx, y: v.y * r + dy };
    });
  }, [setView]);
  const active = useCallback((on: boolean) => { onGesture?.(on); if (on) haptic.light(); }, [onGesture]);
  const settle = useCallback(() => { tx.value = 0; ty.value = 0; sc.value = 1; }, [tx, ty, sc]);
  React.useEffect(() => { kBase.value = view.k; }, [view.k, kBase]);
  // view mudou (commit) -> o SVG novo já reflete o delta, então zera o transform na mesma passada de render
  React.useLayoutEffect(() => { settle(); }, [view, settle]);

  const gesture = useMemo(() => {
    const apply = () => {
      'worklet';
      tx.value = panX.value + (fx.value - w / 2) * (1 - sc.value);
      ty.value = panY.value + (fy.value - h / 2) * (1 - sc.value);
    };
    const pan = Gesture.Pan()
      .minDistance(6)
      .onStart(() => { scheduleOnRN(active, true); })
      .onUpdate((e) => { panX.value = e.translationX; panY.value = e.translationY; apply(); })
      .onFinalize(() => {
        scheduleOnRN(active, false);
        const dx = tx.value, dy = ty.value, s = sc.value;
        panX.value = 0; panY.value = 0;
        if (dx !== 0 || dy !== 0 || s !== 1) scheduleOnRN(commit, dx, dy, s);
      });
    const pinch = Gesture.Pinch()
      .onStart((e) => { fx.value = e.focalX; fy.value = e.focalY; })
      .onUpdate((e) => {
        const k = Math.max(0.5, Math.min(4, kBase.value * e.scale));
        sc.value = k / kBase.value;
        apply();
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [w, h, active, commit, tx, ty, sc, kBase, fx, fy, panX, panY]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: sc.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width: w, height: h }, style]}>
        <Svg width={w} height={h}>
              {E.map(([a, b], i) => {
                const A = nodes[a], B = nodes[b];
                if (!A || !B || hide[A.g] || hide[B.g]) return null;
                const hot = Boolean(sel) && (A.id === sel || B.id === sel);
                return (
                  <Line
                    key={i}
                    x1={sx(A.x)}
                    y1={sy(A.y)}
                    x2={sx(B.x)}
                    y2={sy(B.y)}
                    stroke={hot ? t.accent : t.sep}
                    strokeWidth={hot ? 2 : 1}
                    strokeOpacity={sel && !hot ? 0.35 : 0.85}
                  />
                );
              })}
              {nodes.map((n) => {
                if (hide[n.g]) return null;
                const name = labelOf(n.item);
                const r = (5 + Math.min(8, n.deg * 1.6)) * rScale;
                const isSel = n.id === sel, nb = neigh.has(n.id), dim = Boolean(sel) && !isSel && !nb;
                const cx = sx(n.x), cy = sy(n.y);
                return (
                  <G
                    key={n.id}
                    onPress={() => {
                      haptic.selection();
                      onSelect(n.id);
                    }}
                    opacity={dim ? 0.35 : 1}
                  >
                    <Circle cx={cx} cy={cy} r={Math.max(16, r + 6)} fill="transparent" />
                    <Circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={GROUPS[n.g].color}
                      stroke={isSel ? t.text : 'none'}
                      strokeWidth={isSel ? 2 : 0}
                    />
                    {view.k >= 0.8 || isSel || nb ? (
                      <SvgText
                        x={cx}
                        y={cy - r - 4}
                        fontSize={isSel ? 12 : 10.5}
                        fontWeight={isSel ? 'bold' : 'normal'}
                        fill={t.text}
                        textAnchor="middle"
                      >
                        {name.length > 22 ? name.slice(0, 21) + '…' : name}
                      </SvgText>
                    ) : null}
                  </G>
                );
              })}
        </Svg>
      </Animated.View>
    </GestureDetector>
  );
}

function FullGraph({ nodes, E, hide, sel, neigh, node, view, setView, onSelect, onClose, onOpen }: Omit<CanvasProps, 'w' | 'h' | 'onGesture'> & { node: any; onClose: () => void; onOpen: (file: string) => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, overflow: 'hidden' }}>
      <GraphCanvas w={width} h={height} nodes={nodes} E={E} hide={hide} sel={sel} neigh={neigh} view={view} setView={setView} onSelect={onSelect} />
      <GlassSurface isInteractive style={[s.floatingControls, { top: insets.top + 8, right: 12, bottom: undefined }]}>
        <IconBtn icon="remove" sf="minus" label="Reduzir" onPress={() => setView((v) => { const k = clampK(v.k * 0.8); return { k, x: v.x * (k / v.k), y: v.y * (k / v.k) }; })} size={18} />
        <IconBtn icon="add" sf="plus" label="Ampliar" onPress={() => setView((v) => { const k = clampK(v.k * 1.25); return { k, x: v.x * (k / v.k), y: v.y * (k / v.k) }; })} size={18} />
        <IconBtn icon="scan-outline" sf="viewfinder" label="Centralizar" onPress={() => setView({ x: 0, y: 0, k: 1 })} size={18} />
        <IconBtn icon="close" sf="xmark" label="Fechar tela cheia" onPress={() => { haptic.light(); onClose(); }} size={18} />
      </GlassSurface>
      {node ? (
        <GlassSurface style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 12) + 8, padding: 14, gap: 8, borderRadius: 22 }}>
          <View style={kitStyles.row}>
            <View style={[s.dot, { backgroundColor: GROUPS[node.g as GKey].color }]} />
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, flex: 1 }} numberOfLines={1}>{labelOf(node.item)}</Text>
            <IconBtn icon="close" sf="xmark" label="Limpar seleção" onPress={() => onSelect('')} size={16} />
          </View>
          {node.item?.description ? <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={2}>{node.item.description}</Text> : null}
          {node.item?.file ? <SmallBtn icon="open-outline" sf="arrow.up.right.square" label="Abrir memória" onPress={() => onOpen(String(node.item.file))} /> : null}
        </GlassSurface>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  legendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  canvas: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  floatingControls: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 999,
  },
});
