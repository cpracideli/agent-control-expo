import React, { memo, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import type { Bot, Message } from '@/lib/chat/bridge';
import { provName } from '@/lib/chat/prov';
import { speak, usePlayState } from '@/lib/chat/media';
import { Md } from './Md';
import { BotAvatar, CallSummaryCard, DelegationList, MessageFiles, ToolList, copyText } from './parts';
import { PromptList } from './PromptCard';
import { Badge, IconBtn, SmallBtn, haptic, useToast, type IconName } from './kit';

export type MsgActions = {
  resend: (text: string) => void;
  quote: (text: string) => void;
  fork: (m: Message) => void;
  correct: (m: Message) => void;
  retry: (text: string) => void;
  trace: (traceId: string) => void;
  capture: (kind: 'ticket' | 'memory' | 'draft', m: Message) => void;
  updateCard: (msgId: string, card: any) => void;
  menu: (title: string, items: MenuItem[]) => void;
  selectText: (text: string) => void;
};
export type MenuItem = { icon: IconName; label: string; onPress: () => void; danger?: boolean } | null | false | undefined | '';

export const CAPTURE_KINDS: Record<'ticket' | 'memory' | 'draft', { label: string; icon: IconName }> = {
  ticket: { label: 'Virar Ticket', icon: 'ticket-outline' },
  memory: { label: 'Salvar na Memória', icon: 'bookmark-outline' },
  draft: { label: 'Criar Rascunho', icon: 'mail-outline' },
};

const usd = (n: number) => '$' + (n < 0.01 ? n.toFixed(4) : n.toFixed(2));
const dur = (ms: number) => (ms < 1000 ? ms + ' ms' : ms < 60000 ? (ms / 1000).toFixed(1) + ' s' : Math.floor(ms / 60000) + ' min ' + Math.round((ms % 60000) / 1000) + ' s');
const timeOf = (at?: string) => {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const t = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === today.toDateString() ? t : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + t;
};

function SpeakBtn({ m, chatId }: { m: Message; chatId: string }) {
  const st = usePlayState();
  const toast = useToast();
  const on = st?.id === m.id;
  return (
    <Pressable hitSlop={8} onPress={() => speak(m.id, chatId, m.tts).catch((e) => toast(e.message, 'err'))} accessibilityLabel={on ? 'Parar' : 'Ouvir'}>
      {on && st?.loading ? <ActivityIndicator size="small" color={theme.accent} /> : <Ionicons name={on ? 'stop-circle-outline' : 'volume-medium-outline'} size={16} color={on ? theme.accent : theme.muted} />}
    </Pressable>
  );
}

export const MessageItem = memo(function MessageItem({ m, chatId, bot, botsById, traceId, retryText, actions }: {
  m: Message; chatId: string; bot?: Bot; botsById: Record<string, Bot>; traceId: string; retryText: string | null; actions: MsgActions;
}) {
  const toast = useToast();
  const hasText = Boolean(m.text || m.transcript);
  const capture = hasText ? (Object.keys(CAPTURE_KINDS) as (keyof typeof CAPTURE_KINDS)[]).map((k) => ({ icon: CAPTURE_KINDS[k].icon, label: CAPTURE_KINDS[k].label, onPress: () => actions.capture(k, m) })) : [];
  const openMenu = () => {
    haptic('medium');
    const items: MenuItem[] = m.role === 'user' ? [
      hasText && { icon: 'copy-outline', label: 'Copiar', onPress: () => copyText(m.text || m.transcript || '', toast) },
      m.text && { icon: 'create-outline', label: 'Editar e reenviar', onPress: () => actions.resend(m.text!) },
      { icon: 'git-branch-outline', label: 'Ramificar daqui (Fork)', onPress: () => actions.fork(m) },
      hasText && { icon: 'text-outline', label: 'Selecionar texto', onPress: () => actions.selectText(m.text || m.transcript || '') },
      ...capture,
    ] : [
      m.text && { icon: 'copy-outline', label: 'Copiar', onPress: () => copyText(m.text!, toast) },
      m.text && { icon: 'return-up-back-outline', label: 'Citar', onPress: () => actions.quote(m.text!) },
      { icon: 'git-branch-outline', label: 'Ramificar daqui (Fork)', onPress: () => actions.fork(m) },
      { icon: 'git-network-outline', label: traceId ? 'Ver fluxo deste processamento' : 'Ver fluxo da conversa', onPress: () => actions.trace(traceId) },
      !m.error && { icon: 'flag-outline', label: 'Corrigir comportamento', onPress: () => actions.correct(m) },
      m.text && !m.error && { icon: 'volume-high-outline', label: 'Ouvir', onPress: () => speak(m.id, chatId, m.tts).catch((e) => toast(e.message, 'err')) },
      m.text && { icon: 'text-outline', label: 'Selecionar texto', onPress: () => actions.selectText(m.text!) },
      (m.error || m.stopped) && retryText && { icon: 'refresh-outline', label: 'Tentar de novo', onPress: () => actions.retry(retryText) },
      ...capture,
    ];
    actions.menu(timeOf(m.at), items);
  };

  if (m.role === 'user') {
    const pending = !m.transcript && !m.transcriptFailed && Boolean(m.at) && Date.now() - new Date(m.at!).getTime() < 180000;
    return (
      <Pressable onLongPress={openMenu} delayLongPress={350} style={s.userWrap}>
        <MessageFiles msgId={m.id} files={m.files} transcript={m.transcript} engine={m.transcriptEngine} pending={pending} />
        {m.text ? <View style={s.userBubble}><Text style={s.userText}>{m.text}</Text></View> : null}
        <View style={s.userMeta}>
          {m.injected ? <Text style={s.meta}>📨 passada à tarefa em andamento</Text> : null}
          <Text style={s.meta}>{timeOf(m.at)}</Text>
        </View>
      </Pressable>
    );
  }

  const card = m.meta?.card?.type === 'call-summary' ? m.meta.card : null;
  return (
    <Pressable onLongPress={openMenu} delayLongPress={350} style={s.botWrap}>
      <View style={{ paddingTop: 2 }}><BotAvatar bot={bot} size={28} /></View>
      <View style={[s.botBody, m.error && s.err, m.stopped && { opacity: 0.8 }]}>
        <DelegationList delegations={m.delegations} botsById={botsById} />
        <PromptList prompts={m.prompts} />
        <ToolList tools={m.tools} />
        <MessageFiles msgId={m.id} files={m.files} bot />
        {card ? <CallSummaryCard card={card} onCardUpdate={(c) => actions.updateCard(m.id, c)} /> : m.text ? <Md text={m.text} /> : null}
        <View style={s.metaRow}>
          {bot && bot.id !== 'default' ? <Text style={s.meta}>{bot.name}</Text> : null}
          {m.provider ? <Text style={s.meta}>{provName(m.provider)}</Text> : null}
          {m.usage?.ms ? <Text style={s.meta}>{dur(m.usage.ms)}</Text> : null}
          {m.usage?.turns ? <Text style={s.meta}>{m.usage.turns === 1 ? '1 passo' : m.usage.turns + ' passos'}</Text> : null}
          {m.usage?.cost ? <Text style={s.meta}>{(m.usage.estimated !== false && (m.usage.estimated || m.provider === 'antigravity' || m.provider === 'deepseek') ? '~' : '') + usd(m.usage.cost)}</Text> : null}
          <Text style={s.meta}>{timeOf(m.at)}</Text>
          {m.meta?.fallbackFrom ? <Badge kind="warn">failover</Badge> : null}
          {m.meta?.routedReason === 'light' ? <Badge kind="ok">econômico</Badge> : null}
          {m.meta?.skills?.length ? <Badge>/{m.meta.skills[0]}</Badge> : null}
          {m.meta?.memories?.length ? <Badge>🧠 {m.meta.memories.length}</Badge> : null}
          {m.corrected ? <Badge kind="ok">regra salva</Badge> : null}
          {m.error ? <Badge kind="err">erro</Badge> : null}
          {m.stopped ? <Badge kind="warn">interrompida</Badge> : null}
        </View>
        <View style={s.actRow}>
          {!m.error && !m.stopped && m.text ? <SpeakBtn m={m} chatId={chatId} /> : null}
          {m.text ? <IconBtn icon="copy-outline" size={15} color={theme.muted} label="Copiar" onPress={() => copyText(m.text!, toast)} /> : null}
          {m.text ? <IconBtn icon="return-up-back-outline" size={15} color={theme.muted} label="Citar" onPress={() => actions.quote(m.text!)} /> : null}
          <IconBtn icon="git-network-outline" size={15} color={theme.muted} label="Ver fluxo" onPress={() => actions.trace(traceId)} />
          <IconBtn icon="ellipsis-horizontal" size={15} color={theme.muted} label="Mais ações" onPress={openMenu} />
          {(m.error || m.stopped) && retryText ? <SmallBtn icon="refresh" label="Tentar de novo" onPress={() => actions.retry(retryText)} /> : null}
        </View>
      </View>
    </Pressable>
  );
});

export function useTicker(on = true) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const x = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(x); }, [on]);
}

export type Live = { started: number; texts: string[]; tools: any[]; delegations: any[]; prompts: any[]; provider?: string; bot?: string; phase?: string; model?: string; mcp?: any[] };

export function LiveRun({ live, bot, botsById, onPromptAnswered, onTrace, onStop }: { live: Live; bot?: Bot; botsById: Record<string, Bot>; onPromptAnswered: (p: any) => void; onTrace: () => void; onStop: () => void }) {
  useTicker();
  const secs = Math.round((Date.now() - live.started) / 1000);
  return (
    <View style={s.botWrap}>
      <View style={{ paddingTop: 2 }}><BotAvatar bot={bot} size={28} /></View>
      <View style={[s.botBody, { borderColor: theme.accent + '55' }]}>
        <DelegationList delegations={live.delegations} botsById={botsById} />
        <PromptList prompts={live.prompts} onAnswered={onPromptAnswered} />
        <ToolList tools={live.tools} />
        {live.texts.length ? <Md text={live.texts.join('\n\n')} /> : null}
        <View style={s.metaRow}>
          <ActivityIndicator size="small" color={theme.accent} />
          <Text style={s.meta}>{bot && bot.id !== 'default' ? bot.name + ' · ' : ''}{live.phase === 'writing' ? 'escrevendo…' : 'trabalhando…'} {secs}s{live.model ? ' · ' + live.model : ''}</Text>
          {live.mcp?.length ? <Text style={s.meta} numberOfLines={1}>MCP: {live.mcp.map((x: any) => x.name + (x.status === 'connected' ? '' : ' (' + x.status + ')')).join(', ')}</Text> : null}
          <IconBtn icon="git-network-outline" size={15} color={theme.muted} label="Ver fluxo ao vivo" onPress={onTrace} />
          <IconBtn icon="stop-circle-outline" size={17} color={theme.danger} label="Parar" onPress={onStop} />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  userWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', gap: 4, marginVertical: 4 },
  userBubble: { backgroundColor: theme.accent, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 9 },
  userText: { color: theme.accentText, fontSize: 15.5, lineHeight: 21 },
  userMeta: { flexDirection: 'row', gap: 8 },
  botWrap: { flexDirection: 'row', gap: 8, marginVertical: 6, alignItems: 'flex-start' },
  botBody: { flex: 1, gap: 8, backgroundColor: theme.card, borderRadius: 16, borderTopLeftRadius: 6, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  err: { borderColor: theme.danger + '99', backgroundColor: '#2a1520' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  actRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -2 },
  meta: { color: theme.muted, fontSize: 11.5 },
});
