// Gráficos e medidores da tela Consumo (react-native-svg, paleta semântica Apple iOS 26).
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { resolveKindColor } from '@/components/ops/kit';
import { compact, level, resetsIn, when } from '@/lib/usage/data';

export function providerChartColor(t: ThemeColors, key: string, index = 0): string {
  const map: Record<string, string> = {
    claude: t.warn,
    antigravity: t.accent,
    copilot: t.purple,
    opencode: t.ok,
    deepseek: t.indigo,
  };
  if (map[key]) return map[key];
  const fallback = [t.teal, t.pink, t.accent, t.ok, t.warn, t.indigo, t.purple, t.danger];
  return fallback[index % fallback.length];
}

export function useUsageStyles() {
  const t = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
        mut: { color: t.muted, fontSize: 12.5, lineHeight: 17 },
        meter: { gap: 6 },
        meterH: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
        meterLabel: { color: t.text, fontSize: 14.5, fontWeight: '500', flexShrink: 1 },
        meterVal: { color: t.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
        track: { height: 8, borderRadius: 999, backgroundColor: t.sunken, overflow: 'hidden' },
        meterFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
        flag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
        barsCard: {
          gap: 8,
          backgroundColor: t.cardAlt,
          borderRadius: 16,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: t.border,
          padding: 12,
        },
        barsHead: { gap: 2 },
        barsTitle: { color: t.text, fontSize: 14.5, fontWeight: '700', letterSpacing: -0.15 },
        barsTip: { color: t.muted, fontSize: 12, minHeight: 16, fontVariant: ['tabular-nums'] },
        barMax: { position: 'absolute', top: -2, right: 0, color: t.muted, fontSize: 10, fontVariant: ['tabular-nums'] },
        barX: { position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', color: t.muted, fontSize: 10 },
        donutC: {
          position: 'absolute',
          color: t.text,
          fontSize: 12.5,
          fontWeight: '700',
          maxWidth: 64,
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        },
      }),
    [t],
  );
}

export function Meter({
  label,
  percent,
  resetsAt,
  sub,
}: {
  label: string;
  percent?: number | null;
  resetsAt?: string;
  sub?: string;
}) {
  const t = useTheme();
  const s = useUsageStyles();
  const [nowMs] = useState(() => Date.now());
  // Janela já renovada: o percentual guardado é da janela antiga, então não mostra.
  const resetTs = resetsAt ? new Date(resetsAt).getTime() : NaN;
  const expired = Number.isFinite(resetTs) && resetTs <= nowMs;
  const rawNum = percent == null ? NaN : Number(percent);
  const hasVal = !expired && Number.isFinite(rawNum);
  const p = hasVal ? Math.max(0, Math.min(100, rawNum)) : 0;
  const lv = level(p);
  const color = resolveKindColor(t, lv);
  return (
    <View style={[s.meter, expired && { opacity: 0.6 }]}>
      <View style={s.meterH}>
        <Text style={s.meterLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={s.meterVal}>
          {!hasVal ? '—' : (Math.round(p * 10) / 10).toLocaleString('pt-BR') + '%'}
        </Text>
      </View>
      <View
        style={s.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(p) }}
        accessibilityLabel={label}
      >
        {!expired && (
          <View
            style={{
              width: `${Math.min(100, Math.max(1, p))}%`,
              height: '100%',
              borderRadius: 999,
              backgroundColor: color,
            }}
          />
        )}
      </View>
      <View style={s.meterFoot}>
        <Text style={s.mut}>{expired ? 'Janela renovada · sem leitura nova' : resetsIn(resetsAt)}</Text>
        {!expired && lv !== 'ok' && (
          <View style={s.flag}>
            <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={12} color={color} />
            <Text style={{ color, fontSize: 12, fontWeight: '600' }}>
              {lv === 'err' ? 'quase no limite' : 'alto'}
            </Text>
          </View>
        )}
        {sub ? (
          <Text style={[s.mut, { flexShrink: 1 }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// Linha de status sob um provedor: aviso de dados antigos ou erro simples.
export function LimitStatus({ v }: { v?: any }) {
  const t = useTheme();
  const s = useUsageStyles();
  if (!v) return null;
  if (v.error && v.stale) {
    return (
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <NativeIcon
          sf="exclamationmark.triangle.fill"
          fallback="warning-outline"
          size={13}
          color={t.warn}
          style={{ marginTop: 2 }}
        />
        <Text style={{ color: t.warn, fontSize: 12.5, flex: 1, lineHeight: 17 }}>
          {v.fetchedAt
            ? `Dados desatualizados: última leitura em ${when(v.fetchedAt)}.`
            : 'Dados desatualizados (última leitura válida).'}{' '}
          Erro: {v.error}
        </Text>
      </View>
    );
  }
  if (v.error) return <Text style={{ color: t.danger, fontSize: 12.5 }}>{v.error}</Text>;
  if (v.fetchedAt) return <Text style={s.mut}>Atualizado em {when(v.fetchedAt)}</Text>;
  return null;
}

export type BarRow = { key: string; label: string; short: string; value: number | null; raw: any };

export function BarChart({
  title,
  leading,
  rows,
  color,
  render,
  empty,
  fmtMax,
}: {
  title: string;
  leading?: React.ReactNode;
  rows: BarRow[];
  color: string;
  render: (r: BarRow) => string;
  empty?: string;
  fmtMax?: (n: number) => string;
}) {
  const t = useTheme();
  const s = useUsageStyles();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const rowsKey = `${rows.length}|${rows[0]?.key || ''}`;
  const [prevRowsKey, setPrevRowsKey] = useState(rowsKey);
  if (rowsKey !== prevRowsKey) {
    setPrevRowsKey(rowsKey);
    if (sel !== null) setSel(null);
  }
  const H = 84;
  const available = rows.filter((r) => r.value != null && Number.isFinite(Number(r.value)) && Number(r.value) >= 0);
  const rawMax = Math.max(0, ...available.map((r) => Number(r.value)));
  const max = rawMax > 0 ? rawMax : 1;
  const active = sel != null && sel < rows.length ? rows[sel] : rows[rows.length - 1];
  const n = rows.length || 1;
  const slot = w / n;
  const bw = Math.max(3, Math.min(22, slot * 0.62));
  return (
    <View style={s.barsCard}>
      <View style={s.barsHead}>
        <View style={s.row}>
          {leading}
          <Text style={s.barsTitle}>{title}</Text>
        </View>
        <Text style={s.barsTip} numberOfLines={3}>
          {active ? (active.value == null ? `${active.label} · —` : render(active)) : ''}
        </Text>
      </View>
      {!available.length && empty ? (
        <Text style={s.mut}>{empty}</Text>
      ) : (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && (
            <Svg width={w} height={H + 18}>
              <Line x1={0} x2={w} y1={H} y2={H} stroke={t.sep} strokeWidth={1} />
              <Line x1={0} x2={w} y1={1} y2={1} stroke={t.border} strokeWidth={1} strokeDasharray="3 4" />
              {rows.map((r, i) => {
                const v = r.value == null ? NaN : Number(r.value);
                const h = !Number.isFinite(v) || v <= 0 ? 0 : Math.max(3, (v / max) * (H - 4));
                if (h <= 0) return null;
                const x = i * slot + (slot - bw) / 2;
                return (
                  <Rect
                    key={r.key}
                    x={x}
                    y={H - h}
                    width={bw}
                    height={h}
                    rx={3}
                    fill={color}
                    opacity={sel == null || sel === i ? 1 : 0.35}
                  />
                );
              })}
            </Svg>
          )}
          {w > 0 && (
            <>
              <Text style={s.barMax}>{fmtMax ? fmtMax(rawMax) : compact(max)}</Text>
              <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
                {rows.map((r, i) => (
                  <Pressable
                    key={r.key}
                    style={{ flex: 1 }}
                    onPress={() => {
                      haptic.selection();
                      setSel(sel === i ? null : i);
                    }}
                    accessibilityLabel={`${r.label}: ${r.value == null ? 'sem métrica' : fmtMax ? fmtMax(r.value) : compact(r.value)}`}
                  >
                    <Text
                      style={[s.barX, sel === i && { color: t.text, fontWeight: '700' }]}
                      numberOfLines={1}
                    >
                      {r.short}
                    </Text>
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
export function Donut({
  slices,
  size = 96,
  center,
}: {
  slices: { key: string; value: number; color: string }[];
  size?: number;
  center?: string;
}) {
  const t = useTheme();
  const s = useUsageStyles();
  const valid = slices.filter((x) => Number.isFinite(Number(x.value)) && Number(x.value) > 0);
  const total = valid.reduce((a, b) => a + Number(b.value), 0);
  const r = size / 2 - 8;
  const c = size / 2;
  let a0 = -Math.PI / 2;
  const arcs =
    total > 0
      ? valid.map((sl) => {
          const frac = Number(sl.value) / total;
          const a1 = a0 + Math.min(frac, 0.9999) * Math.PI * 2;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const d = `M ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)}`;
          a0 = a1;
          return { ...sl, d };
        })
      : [];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} stroke={t.sunken} strokeWidth={12} fill="none" />
        {total > 0 &&
          arcs.map((a) => (
            <Path key={a.key} d={a.d} stroke={a.color} strokeWidth={12} fill="none" strokeLinecap="butt" />
          ))}
      </Svg>
      {center ? (
        <Text style={s.donutC} numberOfLines={1}>
          {center}
        </Text>
      ) : null}
    </View>
  );
}

export function Sparkline({
  values,
  color,
  width = 90,
  height = 26,
}: {
  values: (number | null)[];
  color: string;
  width?: number;
  height?: number;
}) {
  const nums = values.map((v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  });
  const max = Math.max(...nums, 0);
  if (nums.length < 2 || max <= 0) return <View style={{ width, height }} />;
  const step = width / (nums.length - 1);
  const pts = nums
    .map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <Svg width={width} height={height}>
      <Polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}
