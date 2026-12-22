// Detalhe de span / grupo de tools (folha inferior). Porte de SpanDetailContent,
// ToolGroupDetailContent e PayloadSection de pages/TraceFlow.jsx.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Badge, IconBtn, SmallBtn, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { provName } from '@/lib/chat/prov';
import {
  STATUS_LABEL, formatClockTime, formatCost, formatDur, formatTokens, isBottleneck, spanDuration, spanKindMeta, splitFilePath, traceDuration,
} from '@/lib/command/traceTree';
import { BotMap, StatusDot, spanDisplayName, statusBadgeKind } from './common';

function PayloadSection({ title, text, defaultOpen = true }: { title: string; text: any; defaultOpen?: boolean }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const str = typeof text === 'string' ? text : text != null ? JSON.stringify(text, null, 2) : '';
  if (!str) return null;
  const isLong = str.length > 280 || str.split('\n').length > 8;
  const copy = async () => {
    try { await Clipboard.setStringAsync(str); haptic.selection(); setCopied(true); toast(`${title} copiado`); setTimeout(() => setCopied(false), 1600); }
    catch { toast('Não foi possível copiar', 'err'); }
  };
  return (
    <View style={s.sec}>
      <View style={s.secHead}>
        <Pressable
          onPress={() => {
            haptic.selection();
            setOpen((v) => !v);
          }}
          style={[s.row, { flex: 1 }]}
          accessibilityState={{ expanded: open }}
        >
          <NativeIcon sf={open ? 'chevron.down' : 'chevron.right'} fallback={open ? 'chevron-down' : 'chevron-forward'} size={14} color={t.muted} />
          <Text style={[s.secTitle, { color: t.text }]}>{title}</Text>
        </Pressable>
        {open && isLong ? (
          <Pressable hitSlop={6} onPress={() => setExpanded((v) => !v)}>
            <Text style={[s.mini, { color: t.accent }]}>{expanded ? 'Recolher' : 'Expandir tudo'}</Text>
          </Pressable>
        ) : null}
        <Pressable hitSlop={6} onPress={copy} accessibilityLabel={`Copiar ${title}`} style={s.row}>
          <NativeIcon sf={copied ? 'checkmark' : 'doc.on.doc'} fallback={copied ? 'checkmark' : 'copy-outline'} size={13} color={t.accent} />
          <Text style={[s.mini, { color: t.accent }]}>Copiar</Text>
        </Pressable>
      </View>
      {open ? <Text selectable style={ops.pre} numberOfLines={expanded || !isLong ? undefined : 10}>{str}</Text> : null}
    </View>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[s.cell, { backgroundColor: t.card, borderColor: t.border }]}>
      <Text style={[s.cellLabel, { color: t.muted }]}>{label}</Text>
      {children}
    </View>
  );
}

function FileChip({ path, extra, onPress }: { path: string; extra?: string; onPress: () => void }) {
  const t = useTheme();
  const { base, dir } = splitFilePath(path);
  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      style={({ pressed }) => [s.fileChip, { backgroundColor: t.sunken, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={s.row}>
        <Text style={[s.fileBase, { color: t.text }]} numberOfLines={1}>{base}</Text>
        {extra ? <Text style={[s.fileDir, { color: t.warn }]}>{extra}</Text> : null}
      </View>
      {dir ? <Text style={[s.fileDir, { color: t.muted }]} numberOfLines={1}>{dir}</Text> : null}
    </Pressable>
  );
}

export function SpanDetailContent({ span, detail, temporalSpans, botMap, onSelectSpan, onFocusRun, now }: {
  span: any; detail: any; temporalSpans: any[]; botMap: BotMap; onSelectSpan: (id: string) => void; onFocusRun?: () => void; now: number;
}) {
  const t = useTheme();
  const toast = useToast();
  const idx = temporalSpans.findIndex((x) => x.id === span.id);
  const prev = idx > 0 ? temporalSpans[idx - 1] : null;
  const next = idx >= 0 && idx < temporalSpans.length - 1 ? temporalSpans[idx + 1] : null;
  const meta = spanKindMeta(span.kind);
  const isRoot = !span.parentSpanId;
  const totalMs = traceDuration(detail, detail?.spans, now);
  const durMs = spanDuration(span, now);
  const bottleneck = isBottleneck(span, totalMs, isRoot, now);
  const botObj = (span.bot && botMap.get(span.bot)) || { id: span.bot, name: span.botName || span.bot || 'Agente' };
  const title = spanDisplayName(span, botMap);
  const costStr = formatCost(span.cost);
  const tokStr = formatTokens(span.usage);
  const spanFiles: string[] = Array.isArray(span.files) ? span.files : [];
  const fileStats: any[] = Array.isArray(detail?.fileStats) ? detail.fileStats : [];
  const copyPath = (p: string) => { Clipboard.setStringAsync(p).then(() => toast('Caminho copiado')).catch(() => {}); };

  return (
    <View style={{ gap: 12 }}>
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={kitStyles.wrap}>
            <Badge kind="muted">{isRoot && span.kind === 'run' ? 'Raiz' : meta.label}</Badge>
            <Badge kind={statusBadgeKind(span.status)}>{STATUS_LABEL[span.status] || span.status}</Badge>
            {bottleneck ? <Badge kind="warn">Gargalo</Badge> : null}
          </View>
          <Text style={[s.h4, { color: t.text }, span.kind === 'tool' && { fontFamily: mono }]} selectable>{title}</Text>
        </View>
        <IconBtn icon="chevron-back" sf="chevron.left" label="Span anterior" disabled={!prev} onPress={() => prev && onSelectSpan(prev.id)} />
        <IconBtn icon="chevron-forward" sf="chevron.right" label="Próximo span" disabled={!next} onPress={() => next && onSelectSpan(next.id)} />
      </View>

      {onFocusRun ? <SmallBtn icon="open-outline" sf="arrow.up.right.square" label="Abrir só este processamento" onPress={onFocusRun} /> : null}

      {span.error || span.status === 'error' ? (
        <View style={[s.errBox, { backgroundColor: t.danger + '18', borderColor: t.danger + '55' }]}>
          <View style={s.row}>
            <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={15} color={t.danger} />
            <Text style={{ color: t.danger, fontWeight: '700' }}>Erro no span</Text>
          </View>
          <Text selectable style={{ color: t.danger, fontFamily: mono, fontSize: 12 }}>{span.error || 'Execução terminou com erro.'}</Text>
        </View>
      ) : null}

      <View style={s.grid}>
        <Cell label="Bot">
          <View style={s.row}>
            <BotAvatar bot={botObj} size={20} />
            <Text style={[s.val, { color: t.text }]} numberOfLines={1}>{span.botName || botObj.name || '—'}</Text>
          </View>
        </Cell>
        <Cell label="Provedor / Modelo">
          <Text style={[s.val, { color: t.text, fontFamily: mono, fontSize: 12 }]} numberOfLines={2}>
            {span.model || (span.provider ? provName(span.provider) : '—')}{span.model && span.provider ? `\n${provName(span.provider)}` : ''}
          </Text>
        </Cell>
        <Cell label="Tempo & Duração">
          <Text style={[s.val, { color: t.text, fontWeight: '700' }]}>{formatDur(durMs)}</Text>
          <Text style={[s.small, { color: t.muted }]}>{formatClockTime(span.startedAt)} → {span.endedAt ? formatClockTime(span.endedAt) : 'agora'}</Text>
        </Cell>
        <Cell label="Custo & Tokens">
          <Text style={[s.val, { color: t.text, fontWeight: '700' }]}>{costStr || '—'}</Text>
          {tokStr ? <Text style={[s.small, { color: t.muted }]}>{tokStr}</Text> : null}
        </Cell>
      </View>

      {spanFiles.length ? (
        <View style={s.sec}>
          <View style={s.secHead}>
            <NativeIcon sf="doc.text" fallback="document-text-outline" size={13} color={t.muted} />
            <Text style={[s.secTitle, { color: t.text, flex: 1 }]}>Arquivos deste span ({spanFiles.length})</Text>
            {span.meta?.fileOp ? <Badge kind={span.meta.fileOp === 'write' ? 'warn' : 'muted'}>{span.meta.fileOp}</Badge> : null}
          </View>
          <View style={s.chips}>{spanFiles.map((p) => <FileChip key={p} path={p} onPress={() => copyPath(p)} />)}</View>
        </View>
      ) : null}

      <PayloadSection key={span.id + ':in'} title={span.kind === 'tool' ? 'Argumentos / Entrada' : 'Entrada / Prompt'} text={span.input} defaultOpen />
      <PayloadSection key={span.id + ':out'} title={span.kind === 'tool' ? 'Resultado da Tool' : 'Saída / Resposta'} text={span.output} defaultOpen={span.kind === 'tool' || !span.input} />

      {fileStats.length ? (
        <View style={s.sec}>
          <View style={s.secHead}>
            <NativeIcon sf="doc.text" fallback="document-text-outline" size={13} color={t.muted} />
            <Text style={[s.secTitle, { color: t.text }]}>Arquivos tocados no trace ({fileStats.length})</Text>
          </View>
          <View style={s.chips}>
            {fileStats.slice(0, 16).map((st) => (
              <FileChip key={st.path} path={st.path} onPress={() => copyPath(st.path)}
                extra={`${st.reads > 0 ? st.reads + 'R' : ''}${st.reads > 0 && st.writes > 0 ? '·' : ''}${st.writes > 0 ? st.writes + 'W' : ''}`} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function ToolGroupDetailContent({ group, onExpandGroup, onSelectSpan, now }: { group: any; onExpandGroup: (id: string) => void; onSelectSpan: (id: string) => void; now: number }) {
  const t = useTheme();
  const durMs = spanDuration(group, now);
  const tools: any[] = Array.isArray(group?.groupedSpans) ? group.groupedSpans : [];
  return (
    <View style={{ gap: 12 }}>
      <View style={kitStyles.wrap}>
        <Badge kind="muted">Grupo de tools</Badge>
        <Badge kind={statusBadgeKind(group.status)}>{STATUS_LABEL[group.status] || group.status}</Badge>
      </View>
      <View style={s.grid}>
        <Cell label="Duração total">
          <Text style={[s.val, { color: t.text, fontWeight: '700' }]}>{formatDur(durMs)}</Text>
          <Text style={[s.small, { color: t.muted }]}>{formatClockTime(group.startedAt)} → {group.endedAt ? formatClockTime(group.endedAt) : 'agora'}</Text>
        </Cell>
        <Cell label="Resumo">
          <Text style={[s.val, { color: t.text, fontFamily: mono, fontSize: 12 }]}>{group.summary || `${group.toolCount} tools`}</Text>
        </Cell>
      </View>
      <SmallBtn icon="expand-outline" sf="arrow.up.left.and.arrow.down.right" label="Expandir no grafo" onPress={() => onExpandGroup(group.id)} />
      <View style={s.sec}>
        <View style={s.secHead}>
          <NativeIcon sf="wrench.and.screwdriver" fallback="build-outline" size={13} color={t.muted} />
          <Text style={[s.secTitle, { color: t.text }]}>Tools neste grupo ({tools.length})</Text>
        </View>
        {tools.map((sp) => {
          const isErr = sp.status === 'error';
          const name = sp.name || sp.label || 'tool';
          return (
            <Pressable
              key={sp.id}
              onPress={() => {
                haptic.selection();
                onSelectSpan(sp.id);
              }}
              style={({ pressed }) => [
                s.groupItem,
                { backgroundColor: isErr ? t.danger + '16' : t.card, borderColor: t.border, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <StatusDot status={sp.status || 'done'} />
              <NativeIcon
                sf={isErr ? 'exclamationmark.triangle.fill' : 'wrench.and.screwdriver'}
                fallback={isErr ? 'warning-outline' : 'build-outline'}
                size={13}
                color={isErr ? t.danger : t.muted}
              />
              <Text style={[s.val, { color: t.text, fontFamily: mono, fontSize: 12.5, flex: 1 }]} numberOfLines={1}>{name}</Text>
              <Text style={[s.small, { color: isErr ? t.danger : t.muted }]}>{formatDur(spanDuration(sp, now))}</Text>
              <NativeIcon sf="chevron.right" fallback="chevron-forward" size={13} color={t.muted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  h4: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { flexBasis: '47%', flexGrow: 1, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 11, gap: 4 },
  cellLabel: { fontSize: 11.5, fontWeight: '500' },
  val: { fontSize: 14, flexShrink: 1 },
  small: { fontSize: 11.5, fontFamily: mono },
  sec: { gap: 6 },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secTitle: { fontWeight: '700', fontSize: 13.5 },
  mini: { fontSize: 12, fontWeight: '700' },
  errBox: { gap: 6, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fileChip: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  fileBase: { fontFamily: mono, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  fileDir: { fontFamily: mono, fontSize: 10.5 },
  groupItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
});
