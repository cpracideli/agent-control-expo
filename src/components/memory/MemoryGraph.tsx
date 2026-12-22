// Grafo navegável das memórias locais (pessoas, projetos, fatos, referências) com react-native-svg.
// O original (MemoryGraph.jsx) já era SVG puro com layout de força em JS — portado 1:1 (lib/memory/graph.ts),
// sem WebView. Arrastar = mover, pinça = zoom, toque no nó = detalhes (+ abrir a memória).
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { Md } from '@/components/chat/Md';
import { Chip, ErrorLine, IconBtn, SmallBtn, kitStyles } from '@/components/ops/kit';
import { GH, GKey, GROUPS, GW, labelOf, layoutGraph } from '@/lib/memory/graph';

const EMPTY: any[] = [];
const clampK = (k: number) => Math.max(0.5, Math.min(4, k));

export default function MemoryGraph({ data, onOpen, onGesture }: {
  data: { data: any; error: string; reload: () => any };
  onOpen: (file: string) => void;
  onGesture?: (active: boolean) => void; // trava a rolagem do ScrollView pai durante arrastar/pinça
}) {
  const items: any[] = Array.isArray(data.data?.items) ? data.data.items : EMPTY;
  const { nodes, E } = useMemo(() => layoutGraph(items), [items]);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hide, setHide] = useState<Partial<Record<GKey, boolean>>>({});
  const [w, setW] = useState(0);
  const h = Math.round(Math.min(Math.max(w * 1.15, 320), 620));
  const u0 = w ? Math.min(w / GW, h / GH) * 1.0 : 0;

  const viewRef = useRef(view); viewRef.current = view;
  const g = useRef<{ x: number; y: number; k: number; d0: number } | null>(null);
  const dist = (t: any[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (e, gs) => e.nativeEvent.touches.length >= 2 || Math.abs(gs.dx) > 5 || Math.abs(gs.dy) > 5,
    onMoveShouldSetPanResponder: (e, gs) => e.nativeEvent.touches.length >= 2 || Math.abs(gs.dx) > 5 || Math.abs(gs.dy) > 5,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const v = viewRef.current;
      const t = e.nativeEvent.touches;
      g.current = { x: v.x, y: v.y, k: v.k, d0: t.length >= 2 ? dist(t as any) : 0 };
      onGesture?.(true);
    },
    onPanResponderMove: (e, gs) => {
      const st = g.current;
      if (!st) return;
      const t = e.nativeEvent.touches;
      if (t.length >= 2) {
        if (!st.d0) { st.d0 = dist(t as any); st.k = viewRef.current.k; st.x = viewRef.current.x; st.y = viewRef.current.y; return; }
        const k = clampK(st.k * (dist(t as any) / st.d0));
        setView({ k, x: st.x * (k / st.k), y: st.y * (k / st.k) });
      } else if (!st.d0) {
        setView((v) => ({ ...v, x: st.x + gs.dx, y: st.y + gs.dy }));
      }
    },
    onPanResponderRelease: () => { g.current = null; onGesture?.(false); },
    onPanResponderTerminate: () => { g.current = null; onGesture?.(false); },
  }), [onGesture]);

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
    <View style={{ gap: 10 }}>
      <ErrorLine error={data.error} onRetry={() => data.reload()} />
      <View style={kitStyles.wrap}>
        {(Object.keys(GROUPS) as GKey[]).map((k) => (
          <Pressable key={k} onPress={() => setHide((x) => ({ ...x, [k]: !x[k] }))}
            style={[kitStyles.row, { gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.cardAlt, opacity: hide[k] ? 0.4 : 1 }]}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: GROUPS[k].color }} />
            <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '600' }}>{GROUPS[k].label} ({nodes.filter((n) => n.g === k).length})</Text>
          </Pressable>
        ))}
      </View>
      <View style={kitStyles.row}>
        <View style={{ flex: 1 }} />
        <IconBtn icon="remove" label="Reduzir" onPress={() => zoom(0.8)} bg={theme.cardAlt} />
        <IconBtn icon="add" label="Ampliar" onPress={() => zoom(1.25)} bg={theme.cardAlt} />
        <IconBtn icon="scan-outline" label="Centralizar" onPress={() => setView({ x: 0, y: 0, k: 1 })} bg={theme.cardAlt} />
      </View>
      <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} {...pan.panHandlers}
        style={{ height: h || 360, borderRadius: 16, overflow: 'hidden', backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }}
        accessibilityLabel="Grafo de memória">
        {w ? (
          <Svg width={w} height={h}>
            {E.map(([a, b], i) => {
              const A = nodes[a], B = nodes[b];
              if (!A || !B || hide[A.g] || hide[B.g]) return null;
              const hot = Boolean(sel) && (A.id === sel || B.id === sel);
              return <Line key={i} x1={sx(A.x)} y1={sy(A.y)} x2={sx(B.x)} y2={sy(B.y)} stroke={hot ? theme.accent : theme.border} strokeWidth={hot ? 2 : 1} strokeOpacity={sel && !hot ? 0.35 : 0.9} />;
            })}
            {nodes.map((n) => {
              if (hide[n.g]) return null;
              const name = labelOf(n.item);
              const r = (5 + Math.min(8, n.deg * 1.6)) * rScale;
              const isSel = n.id === sel, nb = neigh.has(n.id), dim = Boolean(sel) && !isSel && !nb;
              const cx = sx(n.x), cy = sy(n.y);
              return (
                <G key={n.id} onPress={() => setSel(n.id)} opacity={dim ? 0.35 : 1}>
                  <Circle cx={cx} cy={cy} r={Math.max(16, r + 6)} fill="transparent" />
                  <Circle cx={cx} cy={cy} r={r} fill={GROUPS[n.g].color} stroke={isSel ? '#fff' : 'none'} strokeWidth={isSel ? 2 : 0} />
                  {view.k >= 0.8 || isSel || nb ? (
                    <SvgText x={cx} y={cy - r - 4} fontSize={isSel ? 12 : 10.5} fontWeight={isSel ? 'bold' : 'normal'} fill={theme.text} textAnchor="middle">
                      {name.length > 22 ? name.slice(0, 21) + '…' : name}
                    </SvgText>
                  ) : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
        {!items.length && !data.error ? <Text style={[kitStyles.muted, { position: 'absolute', top: 16, left: 16 }]}>Carregando memórias…</Text> : null}
      </View>
      {node ? (
        <View style={[kitStyles.card, { gap: 8 }]}>
          <View style={kitStyles.row}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 16, flex: 1 }} numberOfLines={2}>{labelOf(node.item)}</Text>
            <View style={[kitStyles.row, { gap: 5 }]}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: GROUPS[node.g].color }} />
              <Text style={kitStyles.muted}>{GROUPS[node.g].label}</Text>
            </View>
            <IconBtn icon="close" label="Fechar" onPress={() => setSel(null)} />
          </View>
          {node.item?.description ? <Text style={kitStyles.muted}>{node.item.description}</Text> : null}
          {neigh.size > 0 ? (
            <View style={kitStyles.wrap}>
              {[...neigh].map((id) => { const nb = nodes.find((n) => n.id === id); return nb ? <Chip key={id} label={labelOf(nb.item)} onPress={() => setSel(id)} /> : null; })}
            </View>
          ) : null}
          {node.item?.file ? <SmallBtn icon="open-outline" label="Abrir memória" onPress={() => onOpen(String(node.item.file))} /> : null}
          <Md text={node.item?.body || ''} />
        </View>
      ) : null}
      <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
        <Ionicons name="information-circle-outline" size={14} color={theme.muted} />
        <Text style={[kitStyles.muted, { flex: 1 }]}>{nodes.length} memórias · {E.length} ligações. Toque num nó para ver o conteúdo; arraste para mover e use pinça (ou +/−) para ampliar.</Text>
      </View>
    </View>
  );
}
