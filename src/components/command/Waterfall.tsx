// Linha do tempo hierárquica (waterfall) de um processamento e da conversa agregada.
// Porte de TraceWaterfall / ConversationWaterfall (pages/TraceFlow.jsx), no layout móvel do original.
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControlProps, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Empty, mono } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import {
  STATUS_LABEL, buildSpanTree, formatClockTime, formatCost, formatDur, isBottleneck, spanDuration, spanKindMeta, traceDuration, traceTitle,
} from '@/lib/command/traceTree';
import { BotMap, DurBar, KindIcon, StatusDot, graphNodeTitle, spanDisplayName, spanNodeColor } from './common';

const TICKS = [0, 0.25, 0.5, 0.75, 1];

function Ruler({ totalMs, label, right }: { totalMs: number; label: string; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={s.rulerWrap}>
      <View style={s.rulerTop}>
        <Text style={[s.rulerLabel, { color: t.muted }]}>{label}</Text>
        {right}
      </View>
      <View style={s.ruler}>
        {TICKS.map((p) => (
          <Text
            key={p}
            style={[
              s.tick,
              { color: t.muted },
              p === 0 ? { left: 0 } : p === 1 ? { right: 0 } : { left: `${p * 100}%`, transform: [{ translateX: -14 }] },
            ]}
          >
            {formatDur(totalMs * p)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function SpanName({ span, title, botMap }: { span: any; title: string; botMap: BotMap }) {
  const t = useTheme();
  if (span.kind === 'tool') return <Text style={[s.name, { color: t.text, fontFamily: mono, fontSize: 12.5 }]} numberOfLines={1}>{title}</Text>;
  const bot = span.bot ? botMap.get(span.bot) : null;
  const g = graphNodeTitle(span, title);
  return (
    <View style={s.nameRich}>
      {bot ? <BotAvatar bot={bot} size={16} /> : null}
      <Text style={[s.name, { color: t.text }]} numberOfLines={1}>{g.text}</Text>
      {g.prov ? <Text style={[s.prov, { color: t.muted }]} numberOfLines={1}>{g.prov}</Text> : null}
    </View>
  );
}

type RowProps = {
  span: any; depth: number; hasChildren: boolean; childCount: number; collapsed: boolean; botMap: BotMap;
  durMs: number; leftPct: number; widthPct: number; bottleneck: boolean; selected: boolean; isRoot: boolean;
  onPress: () => void; onToggle: () => void;
};
function SpanRow({ span, depth, hasChildren, childCount, collapsed, botMap, durMs, leftPct, widthPct, bottleneck, selected, isRoot, onPress, onToggle }: RowProps) {
  const t = useTheme();
  const isErr = span.status === 'error';
  const isRun = span.status === 'running';
  const color = spanNodeColor(span, botMap, t);
  const title = spanDisplayName(span, botMap);
  const kindLbl = isRoot && span.kind === 'run' ? 'Raiz' : spanKindMeta(span.kind).label;
  const visDepth = Math.min(depth, 4);
  const durLabel = formatDur(durMs);
  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${kindLbl} ${title}, ${STATUS_LABEL[span.status] || span.status} em ${durLabel}${bottleneck ? ', gargalo' : ''}`}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: isErr ? t.danger + '14' : selected ? t.cardAlt : t.card,
          borderColor: selected ? t.accent : t.border,
          borderLeftColor: color,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <View style={[s.rowTop, { paddingLeft: visDepth * 12 }]}>
        {hasChildren ? (
          <Pressable
            hitSlop={10}
            onPress={() => {
              haptic.selection();
              onToggle();
            }}
            accessibilityLabel={collapsed ? `Expandir ${childCount} filhos` : 'Colapsar filhos'}
            style={s.chev}
          >
            <NativeIcon
              sf={collapsed ? 'chevron.right' : 'chevron.down'}
              fallback={collapsed ? 'chevron-forward' : 'chevron-down'}
              size={13}
              color={t.muted}
            />
          </Pressable>
        ) : <View style={s.chev} />}
        <KindIcon kind={span.kind} status={span.status} size={13} color={color} />
        <SpanName span={span} title={title} botMap={botMap} />
        {collapsed ? <Text style={[s.colCnt, { color: t.muted, backgroundColor: t.sunken }]}>+{childCount}</Text> : null}
        <Text style={[s.dur, { color: isErr ? t.danger : isRun ? t.ok : bottleneck ? t.warn : t.muted }]}>{durLabel}</Text>
      </View>
      <DurBar leftPct={leftPct} widthPct={widthPct} color={color} live={isRun} slow={bottleneck} />
    </Pressable>
  );
}

function EmptyCanvas({ text }: { text: string }) {
  return <View style={{ padding: 24 }}><Empty icon="options-outline" tone="muted" title="Sem spans" text={text} /></View>;
}

// ---------- Waterfall de um processamento ----------
export function TraceWaterfall({ detail, spans, botMap, selectedSpanId, onSelectSpan, now, refreshControl, header }: {
  detail: any; spans: any[]; botMap: BotMap; selectedSpanId: string | null; onSelectSpan: (id: string) => void; now: number;
  refreshControl?: React.ReactElement<RefreshControlProps>; header?: React.ReactElement | null;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const detailId = detail?.id || '';
  const [prevDetailId, setPrevDetailId] = useState(detailId);
  if (detailId !== prevDetailId) {
    setPrevDetailId(detailId);
    if (collapsed.size > 0) setCollapsed(new Set());
  }
  const { rows } = useMemo(() => buildSpanTree(spans, collapsed), [spans, collapsed]);
  const traceStart = useMemo(() => {
    const dStart = Number(detail?.startedAt);
    if (Number.isFinite(dStart) && dStart > 0) return dStart;
    if (!Array.isArray(spans) || !spans.length) return 0;
    const valid = spans.map((x) => Number(x?.startedAt)).filter((n) => Number.isFinite(n) && n > 0);
    return valid.length ? Math.min(...valid) : 0;
  }, [detail?.startedAt, spans]);
  const rawTotal = traceDuration(detail, spans, now);
  const totalMs = Math.max(1, Number.isFinite(rawTotal) ? rawTotal : 1);
  const toggle = (id: string) => setCollapsed((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <FlatList
      data={rows}
      keyExtractor={(r: any) => r.span.id}
      refreshControl={refreshControl}
      contentContainerStyle={{ padding: 12, gap: 6, paddingBottom: 40 }}
      ListHeaderComponent={<View style={{ gap: 8 }}>{header}{rows.length ? <Ruler totalMs={totalMs} label={`Span (${spans.length})`} /> : null}</View>}
      ListEmptyComponent={<EmptyCanvas text="Nenhum span registrado neste trace." />}
      renderItem={({ item }: { item: any }) => {
        const span = item.span;
        const rawDur = spanDuration(span, now);
        const durMs = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
        const spStart = Number(span.startedAt);
        const startOff = Number.isFinite(spStart) && spStart > 0 && traceStart > 0 ? Math.max(0, spStart - traceStart) : 0;
        const rawLeft = (startOff / totalMs) * 100;
        const leftPct = Number.isFinite(rawLeft) ? Math.max(0, Math.min(99, rawLeft)) : 0;
        const rawWidth = (durMs / totalMs) * 100;
        const widthPct = Number.isFinite(rawWidth) ? Math.max(0.5, Math.min(100 - leftPct, rawWidth)) : 0.5;
        return (
          <SpanRow span={span} depth={item.depth} hasChildren={item.hasChildren} childCount={item.childCount} collapsed={item.collapsed} botMap={botMap}
            durMs={durMs} leftPct={leftPct} widthPct={widthPct} bottleneck={isBottleneck(span, totalMs, item.isRoot, now)} isRoot={item.isRoot}
            selected={selectedSpanId === span.id} onPress={() => onSelectSpan(span.id)} onToggle={() => toggle(span.id)} />
        );
      }}
    />
  );
}

// ---------- Waterfall agregado da conversa (recolhível por processamento) ----------
type ConvRow = { key: string; type: 'group'; run: any } | { key: string; type: 'loading'; run: any } | { key: string; type: 'span'; run: any; row: any; traceStart: number };

export function ConversationWaterfall({ aggregate, botMap, selectedSpanKey, onSelectSpanKey, onFocusRun, loadingDetails, now, refreshControl, header }: {
  aggregate: any; botMap: BotMap; selectedSpanKey: string | null; onSelectSpanKey: (k: string) => void; onFocusRun: (traceId: string) => void;
  loadingDetails: boolean; now: number; refreshControl?: React.ReactElement<RefreshControlProps>; header?: React.ReactElement | null;
}) {
  const t = useTheme();
  const [collapsedRuns, setCollapsedRuns] = useState<Set<string>>(() => new Set());
  const [collapsedSpans, setCollapsedSpans] = useState<Set<string>>(() => new Set());
  const runs: any[] = useMemo(() => (Array.isArray(aggregate?.runs) ? aggregate.runs : []), [aggregate]);
  const totalMs = Math.max(1, aggregate?.totalMs || 1);
  const allCollapsed = runs.length > 0 && runs.every((r) => collapsedRuns.has(r.trace.id));
  const toggleRun = (id: string) => setCollapsedRuns((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => {
    haptic.selection();
    setCollapsedRuns(allCollapsed ? new Set() : new Set(runs.map((r) => r.trace.id)));
  };
  const toggleSpan = (k: string) => setCollapsedSpans((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const data = useMemo(() => {
    const out: ConvRow[] = [];
    for (const run of runs) {
      const tr = run.trace;
      out.push({ key: 'g:' + tr.id, type: 'group', run });
      if (collapsedRuns.has(tr.id)) continue;
      if (!run.spans.length) { out.push({ key: 'l:' + tr.id, type: 'loading', run }); continue; }
      const prefix = `${tr.id}::`;
      const local = new Set<string>();
      for (const k of collapsedSpans) if (k.startsWith(prefix)) local.add(k.slice(prefix.length));
      const { rows } = buildSpanTree(run.spans, local);
      const traceStart = run.detail?.startedAt || tr.startedAt || (run.spans[0]?.startedAt || 0);
      for (const row of rows) out.push({ key: prefix + row.span.id, type: 'span', run, row, traceStart });
    }
    return out;
  }, [runs, collapsedRuns, collapsedSpans]);

  return (
    <FlatList
      data={data}
      keyExtractor={(r) => r.key}
      refreshControl={refreshControl}
      contentContainerStyle={{ padding: 12, gap: 6, paddingBottom: 40 }}
      ListHeaderComponent={<View style={{ gap: 8 }}>{header}{runs.length ? (
        <Ruler
          totalMs={totalMs}
          label={`${runs.length} ${runs.length === 1 ? 'processamento' : 'processamentos'} · ${formatDur(totalMs)}`}
          right={<Pressable hitSlop={8} onPress={toggleAll}><Text style={[s.link, { color: t.accent }]}>{allCollapsed ? 'Expandir todos' : 'Recolher todos'}</Text></Pressable>}
        />
      ) : null}</View>}
      ListEmptyComponent={<EmptyCanvas text="Nenhum processamento registrado nesta conversa ainda." />}
      renderItem={({ item }) => {
        const run = item.run;
        const tr = run.trace;
        if (item.type === 'group') {
          const isCol = collapsedRuns.has(tr.id);
          const left = Math.max(0, Math.min(99, (run.offsetMs / totalMs) * 100));
          const width = Math.max(0.8, Math.min(100 - left, (run.durMs / totalMs) * 100));
          const color = spanNodeColor({ kind: 'run', bot: tr.bot, status: tr.status }, botMap, t);
          const cost = formatCost(run.cost);
          return (
            <Pressable
              onPress={() => {
                haptic.selection();
                toggleRun(tr.id);
              }}
              accessibilityState={{ expanded: !isCol }}
              style={({ pressed }) => [
                s.group,
                {
                  backgroundColor: tr.status === 'error' ? t.danger + '14' : t.card,
                  borderColor: t.border,
                  borderLeftColor: color,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <View style={s.rowTop}>
                <NativeIcon
                  sf={isCol ? 'chevron.right' : 'chevron.down'}
                  fallback={isCol ? 'chevron-forward' : 'chevron-down'}
                  size={14}
                  color={t.muted}
                />
                <StatusDot status={tr.status} />
                <Text style={[s.idx, { color: t.muted }]}>#{run.index}</Text>
                <Text style={[s.name, { color: t.text, fontWeight: '700' }]} numberOfLines={1}>{traceTitle(tr)}</Text>
                <Pressable
                  hitSlop={10}
                  onPress={() => {
                    haptic.light();
                    onFocusRun(tr.id);
                  }}
                  accessibilityLabel={`Abrir processamento #${run.index}`}
                  style={{ padding: 2 }}
                >
                  <NativeIcon sf="arrow.up.right.square" fallback="open-outline" size={16} color={t.accent} />
                </Pressable>
              </View>
              <View style={[s.rowTop, { flexWrap: 'wrap', gap: 8 }]}>
                <Text style={[s.meta, { color: t.muted }]}>{formatClockTime(tr.startedAt)}</Text>
                <Text style={[s.meta, { color: t.muted }]}>{formatDur(run.durMs)}</Text>
                <Text style={[s.meta, { color: t.muted }]}>{run.turns} {run.turns === 1 ? 'passo' : 'passos'}</Text>
                <Text style={[s.meta, { color: t.muted }]}>{run.spanCount} spans</Text>
                {cost ? <Text style={[s.meta, { color: t.muted }]}>{cost}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 2 }}>
                  {run.bots.slice(0, 3).map((bid: string) => <BotAvatar key={bid} bot={botMap.get(bid) || { id: bid, name: bid }} size={15} />)}
                </View>
              </View>
              <DurBar leftPct={left} widthPct={width} color={color} live={tr.status === 'running'} minPx={6} />
            </Pressable>
          );
        }
        if (item.type === 'loading') {
          return <Text style={[s.meta, { color: t.muted, paddingLeft: 24, paddingVertical: 4 }]}>{loadingDetails ? 'Carregando spans deste processamento…' : 'Sem spans detalhados para este processamento.'}</Text>;
        }
        const { row, traceStart } = item;
        const span = row.span;
        const key = `${tr.id}::${span.id}`;
        const rawDur = spanDuration(span, now);
        const durMs = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
        const spStart = Number(span.startedAt);
        const relStart =
          Number.isFinite(spStart) && spStart > 0 && traceStart > 0
            ? Math.max(0, Math.min(run.durMs || 0, spStart - traceStart))
            : 0;
        const abs = (Number(run.offsetMs) || 0) + relStart;
        const rawLeft = (abs / totalMs) * 100;
        const leftPct = Number.isFinite(rawLeft) ? Math.max(0, Math.min(99, rawLeft)) : 0;
        const rawWidth = (durMs / totalMs) * 100;
        const widthPct = Number.isFinite(rawWidth) ? Math.max(0.5, Math.min(100 - leftPct, rawWidth)) : 0.5;
        return (
          <SpanRow span={span} depth={row.depth + 1} hasChildren={row.hasChildren} childCount={row.childCount} collapsed={row.collapsed} botMap={botMap}
            durMs={durMs} leftPct={leftPct} widthPct={widthPct} bottleneck={isBottleneck(span, run.durMs, row.isRoot, now)} isRoot={row.isRoot}
            selected={selectedSpanKey === key} onPress={() => onSelectSpanKey(key)} onToggle={() => toggleSpan(key)} />
        );
      }}
    />
  );
}

const s = StyleSheet.create({
  rulerWrap: { gap: 4, paddingHorizontal: 2 },
  rulerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rulerLabel: { fontSize: 12, fontWeight: '700' },
  ruler: { height: 14, position: 'relative' },
  tick: { position: 'absolute', fontSize: 10, fontFamily: mono },
  row: { borderRadius: 14, paddingVertical: 9, paddingHorizontal: 11, gap: 6, borderLeftWidth: 3, borderWidth: StyleSheet.hairlineWidth },
  group: { borderRadius: 16, padding: 12, gap: 6, borderLeftWidth: 3, borderWidth: StyleSheet.hairlineWidth, marginTop: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chev: { width: 16, alignItems: 'center' },
  nameRich: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 },
  name: { fontSize: 13.5, flexShrink: 1, flexGrow: 1 },
  prov: { fontSize: 10.5, flexShrink: 0 },
  colCnt: { fontSize: 11, fontWeight: '700', paddingHorizontal: 5, borderRadius: 6 },
  dur: { fontSize: 11.5, fontFamily: mono },
  idx: { fontFamily: mono, fontSize: 12 },
  meta: { fontSize: 11.5 },
  link: { fontWeight: '700', fontSize: 12.5 },
});
