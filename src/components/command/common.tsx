// Peças compartilhadas do Fluxo ao vivo (porte dos helpers de pages/TraceFlow.jsx).
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import type { IconName, Kind } from '@/components/ops/kit';
import { provName } from '@/lib/chat/prov';
import { spanKindMeta } from '@/lib/command/traceTree';

export type BotMap = Map<string, any>;

const KIND_ICONS: Record<string, IconName> = {
  run: 'hardware-chip-outline',
  delegation: 'arrow-forward',
  task: 'flash-outline',
  council: 'people-outline',
  council_opinion: 'people-outline',
  council_synth: 'layers-outline',
  failover: 'refresh',
  tool: 'build-outline',
};

export function KindIcon({ kind, status, size = 14, color }: { kind?: string; status?: string; size?: number; color?: string }) {
  if (status === 'error') return <Ionicons name="warning-outline" size={size} color={theme.danger} />;
  return <Ionicons name={KIND_ICONS[kind || ''] || 'hardware-chip-outline'} size={size} color={color || theme.muted} />;
}

export function statusBadgeKind(status?: string): Kind {
  if (status === 'done') return 'ok';
  if (status === 'error') return 'err';
  if (status === 'stopped') return 'warn';
  return 'muted';
}

export const statusColor = (status?: string) => (status === 'running' ? theme.ok : status === 'error' ? theme.danger : status === 'stopped' ? theme.warn : theme.muted);

export function spanDisplayName(span: any, botMap: BotMap) {
  if (!span) return '';
  if (span.kind === 'tool') return span.name || span.label || 'tool';
  if (span.label) return span.label;
  if (span.botName) return span.botName;
  const bot = span.bot && botMap.get(span.bot);
  if (bot?.name) return bot.name;
  return span.name || span.bot || spanKindMeta(span.kind).label;
}

export function spanBotColor(span: any, botMap: BotMap) {
  const bot = span?.bot && botMap.get(span.bot);
  if (bot && typeof bot.color === 'string' && bot.color.trim()) return bot.color.trim();
  return '';
}

export function spanNodeColor(span: any, botMap: BotMap) {
  if (span?.status === 'error') return theme.danger;
  if (span?.kind === 'run') return spanBotColor(span, botMap) || theme.accent;
  return spanKindMeta(span?.kind).color;
}

// Emoji removido dos nomes de bot (o avatar já o representa).
const EMOJI_RE = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|‍|️|⃣)+/gu;
export function stripEmoji(str: any) {
  return String(str || '').replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
}

// Nome do nó run/delegação sem emoji; o sufixo "(Provedor)" vira um rótulo curto separado.
export function graphNodeTitle(span: any, title: string) {
  let t = String(title || '');
  let prov = '';
  if (span.kind === 'run' && span.provider) {
    const m = t.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
    if (m) { t = m[1]; prov = provName(span.provider); }
  }
  return { text: stripEmoji(t) || t, prov };
}

export function trunc(str: any, max: number) {
  const s = String(str || '').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// Bolinha de status; pulsa quando "running".
export function StatusDot({ status, size = 8 }: { status?: string; size?: number }) {
  const a = useRef(new Animated.Value(1)).current;
  const live = status === 'running';
  useEffect(() => {
    if (!live) { a.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.3, duration: 700, useNativeDriver: true }),
      Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [live, a]);
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: statusColor(status), opacity: a }} />;
}

// Barra de duração (waterfall) — left/width em %.
export function DurBar({ leftPct, widthPct, color, live, slow, minPx = 4, height = 6 }: { leftPct: number; widthPct: number; color: string; live?: boolean; slow?: boolean; minPx?: number; height?: number }) {
  return (
    <View style={[s.track, { height }]}>
      {[25, 50, 75].map((g) => <View key={g} style={[s.grid, { left: `${g}%` }]} />)}
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: `${leftPct}%`, width: `${widthPct}%`, minWidth: minPx, borderRadius: height / 2, backgroundColor: slow ? theme.warn : color, opacity: live ? 0.95 : 0.8, borderWidth: live ? 1 : 0, borderColor: theme.ok }} />
    </View>
  );
}

const s = StyleSheet.create({
  track: { position: 'relative', backgroundColor: theme.bg, borderRadius: 4, overflow: 'hidden' },
  grid: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: theme.border },
});
