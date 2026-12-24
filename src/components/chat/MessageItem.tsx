import React, { memo, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import type { Bot, Message } from '@/lib/chat/bridge';
import type { Live } from '@/lib/chat/liveRun';
import { provName } from '@/lib/chat/prov';
import { speak, usePlayState } from '@/lib/chat/media';
import { LinkedText } from '@/components/links/LinkedText';
import { Md } from './Md';
import { PageCards } from './PageCards';
import { BotAvatar, CallSummaryCard, DelegationList, MessageFiles, ToolList, copyText } from './parts';
import { PromptList } from './PromptCard';
import { Badge, IconBtn, SmallBtn, useToast, type IconName } from './kit';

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

export type MenuItem =
  | { icon: IconName; label: string; onPress: () => void; danger?: boolean }
  | null
  | false
  | undefined
  | '';

export const CAPTURE_KINDS: Record<'ticket' | 'memory' | 'draft', { label: string; icon: IconName }> = {
  ticket: { label: 'Virar Ticket', icon: 'ticket-outline' },
  memory: { label: 'Salvar na Memória', icon: 'bookmark-outline' },
  draft: { label: 'Criar Rascunho', icon: 'mail-outline' },
};

const usd = (n: number) => '$' + (n < 0.01 ? n.toFixed(4) : n.toFixed(2));
const dur = (ms: number) =>
  ms < 1000
    ? ms + ' ms'
    : ms < 60000
      ? (ms / 1000).toFixed(1) + ' s'
      : Math.floor(ms / 60000) + ' min ' + Math.round((ms % 60000) / 1000) + ' s';

const timeOf = (at?: string) => {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const tm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === today.toDateString()
    ? tm
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + tm;
};

function SpeakBtn({ m, chatId }: { m: Message; chatId: string }) {
  const t = useTheme();
  const st = usePlayState();
  const toast = useToast();
  const on = st?.id === m.id;
  return (
    <Pressable
      hitSlop={8}
      onPress={() => {
        glassHaptic.light();
        speak(m.id, chatId, m.tts).catch((e) => toast(e.message, 'err'));
      }}
      accessibilityLabel={on ? 'Parar' : 'Ouvir'}
      style={s.speakBtn}
    >
      {on && st?.loading ? (
        <ActivityIndicator size="small" color={t.accent} />
      ) : (
        <NativeIcon
          sf={on ? 'stop.circle' : 'speaker.wave.2'}
          fallback={on ? 'stop-circle-outline' : 'volume-medium-outline'}
          size={15}
          color={on ? t.accent : t.muted}
        />
      )}
    </Pressable>
  );
}

export const MessageItem = memo(function MessageItem({
  m,
  chatId,
  bot,
  botsById,
  traceId,
  retryText,
  actions,
}: {
  m: Message;
  chatId: string;
  bot?: Bot;
  botsById: Record<string, Bot>;
  traceId: string;
  retryText: string | null;
  actions: MsgActions;
}) {
  const t = useTheme();
  const toast = useToast();
  const hasText = Boolean(m.text || m.transcript);
  const capture = hasText
    ? (Object.keys(CAPTURE_KINDS) as (keyof typeof CAPTURE_KINDS)[]).map((k) => ({
        icon: CAPTURE_KINDS[k].icon,
        label: CAPTURE_KINDS[k].label,
        onPress: () => actions.capture(k, m),
      }))
    : [];

  const openMenu = () => {
    glassHaptic.medium();
    const items: MenuItem[] =
      m.role === 'user'
        ? [
            hasText && {
              icon: 'copy-outline',
              label: 'Copiar',
              onPress: () => copyText(m.text || m.transcript || '', toast),
            },
            m.text && {
              icon: 'create-outline',
              label: 'Editar e reenviar',
              onPress: () => actions.resend(m.text!),
            },
            {
              icon: 'git-branch-outline',
              label: 'Ramificar daqui (Fork)',
              onPress: () => actions.fork(m),
            },
            hasText && {
              icon: 'text-outline',
              label: 'Selecionar texto',
              onPress: () => actions.selectText(m.text || m.transcript || ''),
            },
            ...capture,
          ]
        : [
            m.text && {
              icon: 'copy-outline',
              label: 'Copiar',
              onPress: () => copyText(m.text!, toast),
            },
            m.text && {
              icon: 'return-up-back-outline',
              label: 'Citar',
              onPress: () => actions.quote(m.text!),
            },
            {
              icon: 'git-branch-outline',
              label: 'Ramificar daqui (Fork)',
              onPress: () => actions.fork(m),
            },
            {
              icon: 'git-network-outline',
              label: traceId ? 'Ver fluxo deste processamento' : 'Ver fluxo da conversa',
              onPress: () => actions.trace(traceId),
            },
            !m.error && {
              icon: 'flag-outline',
              label: 'Corrigir comportamento',
              onPress: () => actions.correct(m),
            },
            m.text &&
              !m.error && {
                icon: 'volume-high-outline',
                label: 'Ouvir',
                onPress: () => speak(m.id, chatId, m.tts).catch((e) => toast(e.message, 'err')),
              },
            m.text && {
              icon: 'text-outline',
              label: 'Selecionar texto',
              onPress: () => actions.selectText(m.text!),
            },
            (m.error || m.stopped) &&
              retryText && {
                icon: 'refresh-outline',
                label: 'Tentar de novo',
                onPress: () => actions.retry(retryText),
              },
            ...capture,
          ];
    actions.menu(timeOf(m.at) || 'Opções da mensagem', items);
  };

  if (m.role === 'user') {
    const pending =
      !m.transcript &&
      !m.transcriptFailed &&
      Boolean(m.at) &&
      Date.now() - new Date(m.at!).getTime() < 180000;
    return (
      <Pressable
        onLongPress={openMenu}
        delayLongPress={320}
        style={({ pressed }) => [s.userWrap, pressed && { opacity: 0.9 }]}
      >
        <MessageFiles
          msgId={m.id}
          files={m.files}
          transcript={m.transcript}
          engine={m.transcriptEngine}
          pending={pending}
        />
        {m.text ? (
          <View style={[s.userBubble, { backgroundColor: t.bubble }]}>
            <LinkedText text={m.text} style={[s.userText, { color: t.bubbleInk }]} />
          </View>
        ) : null}
        {m.text ? <PageCards text={m.text} chatId={chatId} /> : null}
        <View style={s.userMeta}>
          {m.injected ? (
            <View style={s.injectedRow}>
              <NativeIcon sf="paperplane.fill" fallback="paper-plane" size={11} color={t.muted} />
              <Text style={[s.meta, { color: t.muted }]}>passada à tarefa em andamento</Text>
            </View>
          ) : null}
          <Text style={[s.meta, { color: t.muted }]}>{timeOf(m.at)}</Text>
        </View>
      </Pressable>
    );
  }

  const card = m.meta?.card?.type === 'call-summary' ? m.meta.card : null;
  const errBg = t.isDark ? 'rgba(255,69,58,0.16)' : 'rgba(255,59,48,0.08)';
  return (
    <Pressable
      onLongPress={openMenu}
      delayLongPress={320}
      style={({ pressed }) => [s.botWrap, pressed && { opacity: 0.92 }]}
    >
      <View style={{ paddingTop: 2 }}>
        <BotAvatar bot={bot} size={28} />
      </View>
      <View
        style={[
          s.botBody,
          {
            backgroundColor: m.error ? errBg : t.card,
            borderColor: m.error ? t.danger + '88' : t.border,
          },
          !t.isDark && !m.error && s.botShadowLight,
          m.stopped && { opacity: 0.82 },
        ]}
      >
        <DelegationList delegations={m.delegations} botsById={botsById} />
        <PromptList prompts={m.prompts} />
        <ToolList tools={m.tools} />
        <MessageFiles msgId={m.id} files={m.files} bot />
        {card ? (
          <CallSummaryCard card={card} onCardUpdate={(c) => actions.updateCard(m.id, c)} />
        ) : m.text ? (
          <Md text={m.text} />
        ) : null}
        {!card ? <PageCards text={m.text} chatId={chatId} at={m.at} ms={m.usage?.ms} /> : null}
        <View style={s.metaRow}>
          {bot && bot.id !== 'default' ? (
            <Text style={[s.meta, { color: t.muted }]}>{bot.name}</Text>
          ) : null}
          {m.provider ? <Text style={[s.meta, { color: t.muted }]}>{provName(m.provider)}</Text> : null}
          {m.usage?.ms ? <Text style={[s.meta, { color: t.muted }]}>{dur(m.usage.ms)}</Text> : null}
          {m.usage?.turns ? (
            <Text style={[s.meta, { color: t.muted }]}>
              {m.usage.turns === 1 ? '1 passo' : m.usage.turns + ' passos'}
            </Text>
          ) : null}
          {m.usage?.cost ? (
            <Text style={[s.meta, { color: t.muted }]}>
              {(m.usage.estimated !== false &&
              (m.usage.estimated || m.provider === 'antigravity' || m.provider === 'deepseek')
                ? '~'
                : '') + usd(m.usage.cost)}
            </Text>
          ) : null}
          <Text style={[s.meta, { color: t.muted }]}>{timeOf(m.at)}</Text>
          {m.meta?.fallbackFrom ? <Badge kind="warn">failover</Badge> : null}
          {m.meta?.routedReason === 'light' ? <Badge kind="ok">econômico</Badge> : null}
          {m.meta?.skills?.length ? <Badge>/{m.meta.skills[0]}</Badge> : null}
          {m.meta?.memories?.length ? <Badge kind="info">Memória {m.meta.memories.length}</Badge> : null}
          {m.corrected ? <Badge kind="ok">regra salva</Badge> : null}
          {m.error ? <Badge kind="err">erro</Badge> : null}
          {m.stopped ? <Badge kind="warn">interrompida</Badge> : null}
        </View>
        <View style={s.actRow}>
          {!m.error && !m.stopped && m.text ? <SpeakBtn m={m} chatId={chatId} /> : null}
          {m.text ? (
            <IconBtn
              icon="copy-outline"
              size={15}
              color={t.muted}
              label="Copiar"
              onPress={() => copyText(m.text!, toast)}
            />
          ) : null}
          {m.text ? (
            <IconBtn
              icon="return-up-back-outline"
              size={15}
              color={t.muted}
              label="Citar"
              onPress={() => {
                glassHaptic.light();
                actions.quote(m.text!);
              }}
            />
          ) : null}
          <IconBtn
            icon="git-network-outline"
            size={15}
            color={t.muted}
            label="Ver fluxo"
            onPress={() => {
              glassHaptic.light();
              actions.trace(traceId);
            }}
          />
          <IconBtn
            icon="ellipsis-horizontal"
            size={15}
            color={t.muted}
            label="Mais ações"
            onPress={openMenu}
          />
          {(m.error || m.stopped) && retryText ? (
            <SmallBtn icon="refresh" label="Tentar de novo" onPress={() => actions.retry(retryText)} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

/**
 * Hora atual, atualizada a cada segundo e ao voltar para o app. O horário precisa vir do estado:
 * com o React Compiler, um `Date.now()` lido no render fica em cache e o contador congela.
 */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const x = setInterval(tick, 1000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tick();
    });
    return () => {
      clearInterval(x);
      sub.remove();
    };
  }, []);
  return now;
}

const elapsed = (secs: number) =>
  secs < 60 ? `${secs}s` : secs < 3600 ? `${Math.floor(secs / 60)}min ${secs % 60}s` : `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}min`;

export function LiveRun({
  live,
  bot,
  botsById,
  onPromptAnswered,
  onTrace,
  onStop,
}: {
  live: Live;
  bot?: Bot;
  botsById: Record<string, Bot>;
  onPromptAnswered: (p: any) => void;
  onTrace: () => void;
  onStop: () => void;
}) {
  const t = useTheme();
  const now = useNow();
  const secs = Math.max(0, Math.floor((now - live.started) / 1000));
  return (
    <View style={s.botWrap}>
      <View style={{ paddingTop: 2 }}>
        <BotAvatar bot={bot} size={28} />
      </View>
      <View
        style={[
          s.botBody,
          {
            backgroundColor: t.card,
            borderColor: t.accent + '66',
          },
          !t.isDark && s.botShadowLight,
        ]}
      >
        <DelegationList delegations={live.delegations} botsById={botsById} />
        <PromptList prompts={live.prompts} onAnswered={onPromptAnswered} />
        <ToolList tools={live.tools} />
        {live.texts.length ? <Md text={live.texts.join('\n\n')} /> : null}
        <View style={s.metaRow}>
          <ActivityIndicator size="small" color={t.accent} />
          <Text style={[s.meta, { color: t.muted }]}>
            {bot && bot.id !== 'default' ? bot.name + ' · ' : ''}
            {live.phase === 'writing' ? 'escrevendo…' : 'trabalhando…'} {elapsed(secs)}
            {live.model ? ' · ' + live.model : ''}
          </Text>
          {live.mcp?.length ? (
            <Text style={[s.meta, { color: t.muted }]} numberOfLines={1}>
              MCP: {live.mcp.map((x: any) => x.name + (x.status === 'connected' ? '' : ' (' + x.status + ')')).join(', ')}
            </Text>
          ) : null}
          <IconBtn
            icon="git-network-outline"
            size={15}
            color={t.muted}
            label="Ver fluxo ao vivo"
            onPress={onTrace}
          />
          <IconBtn
            icon="stop-circle-outline"
            size={17}
            color={t.danger}
            label="Parar"
            onPress={onStop}
          />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  userWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '84%', gap: 4, marginVertical: 5 },
  userBubble: {
    borderRadius: 20,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: { fontSize: 15.5, lineHeight: 21 },
  userMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  injectedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  botWrap: { flexDirection: 'row', gap: 8, marginVertical: 6, alignItems: 'flex-start' },
  botBody: {
    flex: 1,
    gap: 8,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    padding: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  botShadowLight: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  actRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -2 },
  speakBtn: { padding: 6, borderRadius: 999 },
  meta: { fontSize: 11.5 },
});
