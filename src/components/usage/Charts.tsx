// Gráficos e medidores da tela Consumo (react-native-svg, tudo calculado em JS).
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect, Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { haptic, kindColor } from '@/components/ops/kit';
import { compact, level, resetsIn, when } from '@/lib/usage/data';

export function Meter({ label, percent, resetsAt, sub }: { label: string; percent?: number | null; resetsAt?: string; sub?: string }) {
  // Janela já renovada: o percentual guardado é da janela antiga, então não mostra.
  const expired = Boolean(resetsAt) && new Date(resetsAt!).getTime() <= Date.now();
  const p = expired ? 0 : Math.max(0, Math.min(100, percent ?? 0));
  const lv = level(p);
  const color = kindColor(lv as any);
  return (
    <View style={[s.meter, expired && { opacity: 0.6 }]}>
      <View style={s.meterH}>
        <Text style={s.meterLabel} numberOfLines={1}>{label}</Text>
        <Text style={s.meterVal}>{expired || percent == null ? '—' : (Math.round(p * 10) / 10).toLocaleString('pt-BR') + '%'}</Text>
      </View>
      <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(p) }} accessibilityLabel={label}>
        {!expired && <View style={{ width: `${Math.min(100, Math.max(1, p))}%`, height: '100%', borderRadius: 4, backgroundColor: color }} />}
      </View>
      <View style={s.meterFoot}>
        <Text style={s.mut}>{expired ? 'Janela renovada · sem leitura nova' : resetsIn(resetsAt)}</Text>
        {!expired && lv !== 'ok' && (
          <View style={s.flag}><Ionicons name="warning-outline" size={12} color={color} /><Text style={{ color, fontSize: 12 }}>{lv === 'err' ? 'quase no limite' : 'alto'}</Text></View>
        )}
        {sub ? <Text style={[s.mut, { flexShrink: 1 }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
    </View>
  );
}

// Linha de status sob um provedor: aviso de dados antigos ou erro simples.
export function LimitStatus({ v }: { v?: any }) {
  if (!v) return null;
  if (v.error && v.stale) {
    return (
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <Ionicons name="warning-outline" size={13} color={theme.warn} style={{ marginTop: 2 }} />
        <Text style={{ color: theme.warn, fontSize: 12.5, flex: 1 }}>
          {v.fetchedAt ? `Dados desatualizados: última leitura em ${when(v.fetchedAt)}.` : 'Dados desatualizados (última leitura válida).'} Erro: {v.error}
        </Text>
      </View>
    );
  }
  if (v.error) return <Text style={{ color: theme.danger, fontSize: 12.5 }}>{v.error}</Text>;
  if (v.fetchedAt) return <Text style={s.mut}>Atualizado em {when(v.fetchedAt)}</Text>;
  return null;
}

export type BarRow = { key: string; label: string; short: string; value: number | null; raw: any };

export function BarChart({ title, rows, color, render, empty, fmtMax }: {
  title: string; rows: BarRow[]; color: string; render: (r: BarRow) => string; empty?: string; fmtMax?: (n: number) => string;
}) {
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const H = 84;
  const available = rows.filter((r) => r.value != null);
  const rawMax = Math.max(0, ...available.map((r) => r.value as number));
  const max = rawMax > 0 ? rawMax : 1;
  const active = sel != null ? rows[sel] : rows[rows.length - 1];
  const n = rows.length || 1;
  const slot = w / n;
  const bw = Math.max(3, Math.min(22, slot * 0.62));
  return (
    <View style={s.barsCard}>
      <View style={s.barsHead}>
        <Text style={s.barsTitle}>{title}</Text>
        <Text style={s.barsTip} numberOfLines={3}>{active ? (active.value == null ? `${active.label} · —` : render(active)) : ''}</Text>
      </View>
      {!available.length && empty ? <Text style={s.mut}>{empty}</Text> : (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && (
            <Svg width={w} height={H + 18}>
              <Line x1={0} x2={w} y1={H} y2={H} stroke={theme.border} strokeWidth={1} />
              <Line x1={0} x2={w} y1={1} y2={1} stroke={theme.border} strokeWidth={1} strokeDasharray="3 4" />
              {rows.map((r, i) => {
                const h = r.value == null ? 0 : Math.max(r.value ? 3 : 0, (r.value / max) * (H - 4));
                const x = i * slot + (slot - bw) / 2;
                return <Rect key={r.key} x={x} y={H - h} width={bw} height={h} rx={2.5} fill={color} opacity={sel == null || sel === i ? 1 : 0.4} />;
              })}
            </Svg>
          )}
          {w > 0 && (
            <>
              <Text style={s.barMax}>{fmtMax ? fmtMax(rawMax) : compact(max)}</Text>
              <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
                {rows.map((r, i) => (
                  <Pressable key={r.key} style={{ flex: 1 }} onPress={() => { haptic('select'); setSel(sel === i ? null : i); }}
                    accessibilityLabel={`${r.label}: ${r.value == null ? 'sem métrica' : fmtMax ? fmtMax(r.value) : compact(r.value)}`}>
                    <Text style={[s.barX, sel === i && { color: theme.text }]} numberOfLines={1}>{r.short}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

// Rosca de participação (por provedor).
export function Donut({ slices, size = 96, center }: { slices: { key: string; value: number; color: string }[]; size?: number; center?: string }) {
  const total = slices.reduce((a, b) => a + b.value, 0);
  const r = size / 2 - 8, c = size / 2;
  let a0 = -Math.PI / 2;
  const arcs = slices.filter((x) => x.value > 0).map((sl) => {
    const frac = sl.value / total;
    const a1 = a0 + Math.min(frac, 0.9999) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)}`;
    a0 = a1;
    return { ...sl, d };
  });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} stroke={theme.cardAlt} strokeWidth={12} fill="none" />
        {total > 0 && arcs.map((a) => <Path key={a.key} d={a.d} stroke={a.color} strokeWidth={12} fill="none" strokeLinecap="butt" />)}
      </Svg>
      {center ? <Text style={s.donutC} numberOfLines={1}>{center}</Text> : null}
    </View>
  );
}

export function Sparkline({ values, color, width = 90, height = 26 }: { values: (number | null)[]; color: string; width?: number; height?: number }) {
  const nums = values.map((v) => v || 0);
  const max = Math.max(...nums, 0);
  if (nums.length < 2 || max <= 0) return <View style={{ width, height }} />;
  const step = width / (nums.length - 1);
  const pts = nums.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height}>
      <Polyline points={pts} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mut: { color: theme.muted, fontSize: 12 },
  meter: { gap: 5 },
  meterH: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  meterLabel: { color: theme.text, fontSize: 14, flexShrink: 1 },
  meterVal: { color: theme.text, fontSize: 15, fontWeight: '800' },
  track: { height: 8, borderRadius: 4, backgroundColor: theme.cardAlt, overflow: 'hidden' },
  meterFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  barsCard: { gap: 8, backgroundColor: theme.cardAlt, borderRadius: 12, padding: 10 },
  barsHead: { gap: 2 },
  barsTitle: { color: theme.text, fontSize: 14, fontWeight: '700' },
  barsTip: { color: theme.muted, fontSize: 12, minHeight: 16 },
  barMax: { position: 'absolute', top: -2, right: 0, color: theme.muted, fontSize: 10 },
  barX: { position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', color: theme.muted, fontSize: 10 },
  donutC: { position: 'absolute', color: theme.text, fontSize: 12, fontWeight: '800', maxWidth: 60, textAlign: 'center' },
});
