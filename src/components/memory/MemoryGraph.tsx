// Grafo navegável das memórias locais (pessoas, projetos, fatos, referências) com react-native-svg.
// O original (MemoryGraph.jsx) já era SVG puro com layout de força em JS — portado 1:1 (lib/memory/graph.ts),
// sem WebView. Arrastar = mover, pinça = zoom, toque no nó = detalhes (+ abrir a memória).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderHandlers } from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Card } from '@/components/ui';
import { Md } from '@/components/chat/Md';
import { Chip, ErrorLine, IconBtn, SmallBtn, kitStyles, useOpsStyles } from '@/components/ops/kit';
import { GH, GKey, GROUPS, GW, labelOf, layoutGraph } from '@/lib/memory/graph';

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
  const h = Math.round(Math.min(Math.max(w * 1.15, 320), 620));
  const u0 = w ? Math.min(w / GW, h / GH) * 1.0 : 0;

  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const g = useRef<{ x: number; y: number; k: number; d0: number } | null>(null);
  const [panHandlers, setPanHandlers] = useState<GestureResponderHandlers>({});

  useEffect(() => {
    const dist = (touches: any[]) => Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (e, gs) => e.nativeEvent.touches.length >= 2 || Math.abs(gs.dx) > 5 || Math.abs(gs.dy) > 5,
      onMoveShouldSetPanResponder: (e, gs) => e.nativeEvent.touches.length >= 2 || Math.abs(gs.dx) > 5 || Math.abs(gs.dy) > 5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const v = viewRef.current;
        const touches = e.nativeEvent.touches;
        g.current = { x: v.x, y: v.y, k: v.k, d0: touches.length >= 2 ? dist(touches as any) : 0 };
        onGesture?.(true);
      },
      onPanResponderMove: (e, gs) => {
        const st = g.current;
        if (!st) return;
        const touches = e.nativeEvent.touches;
        if (touches.length >= 2) {
          if (!st.d0) {
            st.d0 = dist(touches as any);
            st.k = viewRef.current.k;
            st.x = viewRef.current.x;
            st.y = viewRef.current.y;
            return;
          }
          if (st.d0 < 1) return;
          const k = clampK(st.k * (dist(touches as any) / st.d0));
          setView({ k, x: st.x * (k / st.k), y: st.y * (k / st.k) });
        } else if (!st.d0) {
          setView((v) => ({ ...v, x: st.x + gs.dx, y: st.y + gs.dy }));
        }
      },
      onPanResponderRelease: () => { g.current = null; onGesture?.(false); },
      onPanResponderTerminate: () => { g.current = null; onGesture?.(false); },
    });
    const raf = requestAnimationFrame(() => setPanHandlers(responder.panHandlers));
    return () => cancelAnimationFrame(raf);
  }, [onGesture]);

  const zoom = (m: number) => setView((v) => { const k = clampK(v.k * m); return { k, x: v.x * (k / v.k), y: v.y * (k / v.k) }; });
  const sx = (x: number) => w / 2 + (x - GW / 2) * u0 * view.k + view.x;
  const sy = (y: number) => h / 2 + (y - GH / 2) * u0 * view.k + view.y;
  const rScale = Math.max(0.7, Math.min(1.8, Math.sqrt(view.k)));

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
          {...panHandlers}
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
                      setSel(n.id);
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
        </GlassSurface>
      </View>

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
          {nodes.length} memórias · {E.length} ligações. Toque num nó para ver o conteúdo; arraste para mover e use pinça (ou +/−) para ampliar.
        </Text>
      </View>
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
