// Detalhe de span / grupo de tools (folha inferior). Porte de SpanDetailContent,
// ToolGroupDetailContent e PayloadSection de pages/TraceFlow.jsx.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { theme } from '@/constants/theme';
import { Badge, IconBtn, SmallBtn, haptic, kitStyles, mono, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { provName } from '@/lib/chat/prov';
import {
  STATUS_LABEL, formatClockTime, formatCost, formatDur, formatTokens, isBottleneck, spanDuration, spanKindMeta, splitFilePath, traceDuration,
} from '@/lib/command/traceTree';
import { BotMap, StatusDot, spanDisplayName, statusBadgeKind } from './common';

function PayloadSection({ title, text, defaultOpen = true }: { title: string; text: any; defaultOpen?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const str = typeof text === 'string' ? text : text != null ? JSON.stringify(text, null, 2) : '';
  if (!str) return null;
  const isLong = str.length > 280 || str.split('\n').length > 8;
  const copy = async () => {
    try { await Clipboard.setStringAsync(str); haptic('select'); setCopied(true); toast(`${title} copiado`); setTimeout(() => setCopied(false), 1600); }
    catch { toast('Não foi possível copiar', 'err'); }
  };
  return (
    <View style={s.sec}>
      <View style={s.secHead}>
        <Pressable onPress={() => setOpen((v) => !v)} style={[s.row, { flex: 1 }]} accessibilityState={{ expanded: open }}>
          <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={theme.muted} />
          <Text style={s.secTitle}>{title}</Text>
        </Pressable>
        {open && isLong ? <Pressable hitSlop={6} onPress={() => setExpanded((v) => !v)}><Text style={s.mini}>{expanded ? 'Recolher' : 'Expandir tudo'}</Text></Pressable> : null}
        <Pressable hitSlop={6} onPress={copy} accessibilityLabel={`Copiar ${title}`} style={s.row}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={13} color={theme.accent} />
          <Text style={s.mini}>Copiar</Text>
        </Pressable>
      </View>
      {open ? <Text selectable style={kitStyles.pre} numberOfLines={expanded || !isLong ? undefined : 10}>{str}</Text> : null}
    </View>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={s.cell}>
      <Text style={s.cellLabel}>{label}</Text>
      {children}
    </View>
  );
}

function FileChip({ path, extra, onPress }: { path: string; extra?: string; onPress: () => void }) {
  const { base, dir } = splitFilePath(path);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.fileChip, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={s.row}>
        <Text style={s.fileBase} numberOfLines={1}>{base}</Text>
        {extra ? <Text style={[s.fileDir, { color: theme.warn }]}>{extra}</Text> : null}
      </View>
      {dir ? <Text style={s.fileDir} numberOfLines={1}>{dir}</Text> : null}
    </Pressable>
  );
}

export function SpanDetailContent({ span, detail, temporalSpans, botMap, onSelectSpan, onFocusRun, now }: {
  span: any; detail: any; temporalSpans: any[]; botMap: BotMap; onSelectSpan: (id: string) => void; onFocusRun?: () => void; now: number;
}) {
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
          <Text style={[s.h4, span.kind === 'tool' && { fontFamily: mono }]} selectable>{title}</Text>
        </View>
        <IconBtn icon="chevron-back" label="Span anterior" disabled={!prev} onPress={() => prev && onSelectSpan(prev.id)} />
        <IconBtn icon="chevron-forward" label="Próximo span" disabled={!next} onPress={() => next && onSelectSpan(next.id)} />
      </View>

      {onFocusRun ? <SmallBtn icon="open-outline" label="Abrir só este processamento" onPress={onFocusRun} /> : null}

      {span.error || span.status === 'error' ? (
        <View style={s.errBox}>
          <View style={s.row}><Ionicons name="warning-outline" size={15} color={theme.danger} /><Text style={{ color: theme.danger, fontWeight: '700' }}>Erro no span</Text></View>
          <Text selectable style={{ color: theme.danger, fontFamily: mono, fontSize: 12 }}>{span.error || 'Execução terminou com erro.'}</Text>
        </View>
      ) : null}

      <View style={s.grid}>
        <Cell label="Bot">
          <View style={s.row}><BotAvatar bot={botObj} size={20} /><Text style={s.val} numberOfLines={1}>{span.botName || botObj.name || '—'}</Text></View>
        </Cell>
        <Cell label="Provedor / Modelo">
          <Text style={[s.val, { fontFamily: mono, fontSize: 12 }]} numberOfLines={2}>
            {span.model || (span.provider ? provName(span.provider) : '—')}{span.model && span.provider ? `\n${provName(span.provider)}` : ''}
          </Text>
        </Cell>
        <Cell label="Tempo & Duração">
          <Text style={[s.val, { fontWeight: '700' }]}>{formatDur(durMs)}</Text>
          <Text style={s.small}>{formatClockTime(span.startedAt)} → {span.endedAt ? formatClockTime(span.endedAt) : 'agora'}</Text>
        </Cell>
        <Cell label="Custo & Tokens">
          <Text style={[s.val, { fontWeight: '700' }]}>{costStr || '—'}</Text>
          {tokStr ? <Text style={s.small}>{tokStr}</Text> : null}
        </Cell>
      </View>

      {spanFiles.length ? (
        <View style={s.sec}>
          <View style={s.secHead}>
            <Ionicons name="document-text-outline" size={13} color={theme.muted} />
            <Text style={[s.secTitle, { flex: 1 }]}>Arquivos deste span ({spanFiles.length})</Text>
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
            <Ionicons name="document-text-outline" size={13} color={theme.muted} />
            <Text style={s.secTitle}>Arquivos tocados no trace ({fileStats.length})</Text>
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
          <Text style={[s.val, { fontWeight: '700' }]}>{formatDur(durMs)}</Text>
          <Text style={s.small}>{formatClockTime(group.startedAt)} → {group.endedAt ? formatClockTime(group.endedAt) : 'agora'}</Text>
        </Cell>
        <Cell label="Resumo">
          <Text style={[s.val, { fontFamily: mono, fontSize: 12 }]}>{group.summary || `${group.toolCount} tools`}</Text>
        </Cell>
      </View>
      <SmallBtn icon="expand-outline" label="Expandir no grafo" onPress={() => onExpandGroup(group.id)} />
      <View style={s.sec}>
        <View style={s.secHead}>
          <Ionicons name="build-outline" size={13} color={theme.muted} />
          <Text style={s.secTitle}>Tools neste grupo ({tools.length})</Text>
        </View>
        {tools.map((sp) => {
          const isErr = sp.status === 'error';
          const name = sp.name || sp.label || 'tool';
          return (
            <Pressable key={sp.id} onPress={() => onSelectSpan(sp.id)} style={({ pressed }) => [s.groupItem, isErr && { backgroundColor: theme.danger + '14' }, { opacity: pressed ? 0.6 : 1 }]}>
              <StatusDot status={sp.status || 'done'} />
              <Ionicons name={isErr ? 'warning-outline' : 'build-outline'} size={13} color={isErr ? theme.danger : theme.muted} />
              <Text style={[s.val, { fontFamily: mono, fontSize: 12.5, flex: 1 }]} numberOfLines={1}>{name}</Text>
              <Text style={[s.small, isErr && { color: theme.danger }]}>{formatDur(spanDuration(sp, now))}</Text>
              <Ionicons name="chevron-forward" size={14} color={theme.muted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  h4: { color: theme.text, fontSize: 17, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { flexBasis: '47%', flexGrow: 1, backgroundColor: theme.cardAlt, borderRadius: 12, padding: 10, gap: 4 },
  cellLabel: { color: theme.muted, fontSize: 11.5 },
  val: { color: theme.text, fontSize: 14, flexShrink: 1 },
  small: { color: theme.muted, fontSize: 11.5, fontFamily: mono },
  sec: { gap: 6 },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secTitle: { color: theme.text, fontWeight: '700', fontSize: 13.5 },
  mini: { color: theme.accent, fontSize: 12, fontWeight: '700' },
  errBox: { gap: 6, padding: 10, borderRadius: 12, backgroundColor: theme.danger + '1a', borderWidth: 1, borderColor: theme.danger + '55' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fileChip: { backgroundColor: theme.cardAlt, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, maxWidth: '100%' },
  fileBase: { color: theme.text, fontFamily: mono, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  fileDir: { color: theme.muted, fontFamily: mono, fontSize: 10.5 },
  groupItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 10, backgroundColor: theme.cardAlt, borderRadius: 10 },
});
