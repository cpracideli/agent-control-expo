// Central "Hoje": Briefing Diário, Aguardando sua decisão (Action Inbox), Execuções ativas e Tickets prioritários.
// Porte Liquid Glass iOS 26 de pages/Hoje.jsx (+ dados montados em pages/Command.jsx).
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { GlassPill } from '@/components/ui';
import { ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { dur, sameDay, useBridgeEvents, useLoad, chatIdParam } from '@/lib/ops/util';
import {
  Badge,
  Chip,
  Empty,
  ErrorLine,
  MenuRow,
  Page,
  Section,
  Skeleton,
  SmallBtn,
  ToastHost,
  kitStyles,
  useOpsStyles,
  useToast,
} from '@/components/ops/kit';
import { DraftCard, PromptApproval, ReviewTicketRow, resolvePrioColor } from '@/components/ops/inbox';
import BriefingBlock from '@/components/ops/briefing';
import BotAvatar from '@/components/ops/BotAvatar';
import ReliabilityLight, { useReliability } from '@/components/ops/ReliabilityLight';

const SYS_PROMPT_RE =
  /^(Você está conversando com o usuário|IMPORTANTE:\s*agora você atende um PEDIDO DE OUTRO BOT|\[Pedido do bot |\[Contexto recuperado automaticamente|\[Conversa em grupo:)/i;

function runLabel(run: any, task: any, act: any, chat: any) {
  if (task?.title) return task.title;
  const raw = String(run?.prompt || '').replace(/\s+/g, ' ').trim();
  if (raw && !SYS_PROMPT_RE.test(raw)) return '"' + raw.slice(0, 60) + '"';
  const actTitle = String(act?.title || '').replace(/^[^←]+←\s*/, '').trim();
  if (actTitle) return actTitle.slice(0, 60);
  if (chat?.title) return String(chat.title).slice(0, 60);
  return 'Em execução…';
}

export default function HojeScreen({ onOpenFlow }: { onOpenFlow?: (botId?: string) => void } = {}) {
  return (
    <ToastHost>
      <HojeInner onOpenFlow={onOpenFlow} />
    </ToastHost>
  );
}

const FILTERS: [string, string][] = [
  ['all', 'Todos'],
  ['draft', 'Rascunhos'],
  ['prompt', 'Aprovações'],
  ['nudge', 'Nudges'],
  ['review', 'Revisão'],
];
const MAX_ITEMS = 4;
const ST_LABEL: Record<string, string> = {
  todo: 'A fazer',
  in_progress: 'Em andamento',
  review: 'Em revisão',
  blocked: 'Bloqueada',
  done: 'Concluída',
};

function HojeInner({ onOpenFlow }: { onOpenFlow?: (botId?: string) => void }) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const navigateScreen = useNavigateScreen();
  const bots = useLoad(() => ops.bots(), [], 60000);
  const ov = useLoad(() => ops.overview(), [], 4000);
  const activity = useLoad(() => ops.activity(), [], 4000);
  const chats = useLoad(() => ops.chats(), [], 15000);
  const tasks = useLoad(() => ops.tasks(), [], 6000);
  const tickets = useLoad(() => ops.tickets(), [], 20000);
  const scheds = useLoad(() => ops.schedules(), [], 30000);
  const inbox = useLoad(() => ops.inbox(), [], 20000);
  const briefing = useLoad(() => ops.briefing(), [], 10 * 60000);
  const me = useLoad(() => ops.me(), []);
  const rel = useReliability();
  const [onboardDismissed, setOnboardDismissed] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem('acp_onboard_dismissed').then((v) => setOnboardDismissed(v === '1'));
  }, []);
  useBridgeEvents(['draft', 'prompt', 'task'], () => {
    inbox.reload();
    tasks.reload();
  });

  const refreshAll = async () => {
    await Promise.all([bots, ov, activity, chats, tasks, tickets, scheds, inbox, briefing].map((l) => l.reload()));
    rel.load(true);
  };
  const [pulling, setPulling] = useState(false);

  const taskList: any[] = useMemo(() => (Array.isArray(tasks.data) ? tasks.data : []), [tasks.data]);
  const running: any[] = useMemo(() => (Array.isArray(ov.data?.running) ? ov.data.running : []), [ov.data]);
  const botList: any[] = useMemo(() => (Array.isArray(bots.data) ? bots.data : []), [bots.data]);
  const botsById = useMemo(() => Object.fromEntries(botList.map((b) => [b.id, b])), [botList]);
  const byBot = useMemo(() => {
    const chatById: Record<string, any> = {};
    for (const c of Array.isArray(chats.data) ? chats.data : []) chatById[c.id] = c;
    const actByChat: Record<string, any> = {};
    for (const a of Array.isArray(activity.data) ? activity.data : []) {
      if (a.kind === 'running' && a.chatId) actByChat[a.chatId] = a;
    }
    const m: Record<string, any> = {};
    for (const r of running) {
      const task = taskList.find((tk) => tk.chatId === r.chatId);
      const act = actByChat[r.chatId];
      const chat = chatById[r.chatId];
      const id = r.bot || task?.bot || act?.bot || chat?.bot || 'default';
      if (!m[id]) m[id] = { run: r, task, act, chat, count: 1 };
      else {
        m[id].count += 1;
        if ((r.started || 0) >= (m[id].run?.started || 0)) {
          Object.assign(m[id], {
            run: r,
            task: task || m[id].task,
            act: act || m[id].act,
            chat: chat || m[id].chat,
          });
        }
      }
    }
    return m;
  }, [running, taskList, activity.data, chats.data]);

  const now = new Date();
  const h = now.getHours();
  const greet = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const first = String(me.data?.name || '').trim().split(/\s+/)[0];
  const pendingInboxCount = Number(inbox.data?.total || 0);

  const openFlow = (botId?: string) =>
    onOpenFlow
      ? onOpenFlow(botId)
      : navigateScreen('command', { tab: 'flow', ...(botId ? { botId } : {}) });

  return (
    <Page
      refreshing={pulling}
      onRefresh={async () => {
        setPulling(true);
        await refreshAll();
        setPulling(false);
      }}
    >
      <View style={{ gap: 2 }}>
        <Text style={[s.greet, { color: t.text }]}>
          {greet}
          {first ? ', ' + first : ''}
        </Text>
        <Text style={opsStyles.muted}>
          Central Hoje · {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        <GlassPill
          label="Nova conversa"
          icon={{ sf: 'bubble.left.fill', fallback: 'chatbubble-outline', color: t.accent }}
          onPress={() => navigateScreen('chat')}
        />
        <GlassPill
          label="Action Inbox"
          icon={{ sf: 'tray.fill', fallback: 'file-tray-outline', color: pendingInboxCount ? t.danger : t.accent }}
          badge={pendingInboxCount || undefined}
          onPress={() => navigateScreen('inbox')}
        />
        <GlassPill
          label="Board"
          icon={{ sf: 'checklist', fallback: 'checkbox-outline', color: t.ok }}
          onPress={() => navigateScreen('board')}
        />
        <GlassPill
          label="Fluxo ao vivo"
          icon={{ sf: 'point.3.connected.trianglepath.dotted', fallback: 'git-network-outline', color: t.indigo }}
          onPress={() => openFlow()}
        />
      </ScrollView>

      <ReliabilityLight data={rel.data} setData={rel.setData} onChanged={() => rel.load(true)} />
      <ErrorLine error={ov.error && 'Ponte: ' + ov.error} onRetry={() => ov.reload()} />

      {!onboardDismissed ? (
        <Section
          icon="sparkles-outline"
          title="Comece por aqui"
          right={
            <Pressable
              hitSlop={8}
              onPress={() => {
                glassHaptic.light();
                setOnboardDismissed(true);
                AsyncStorage.setItem('acp_onboard_dismissed', '1');
              }}
            >
              <NativeIcon sf="xmark" fallback="close" size={16} color={t.muted} />
            </Pressable>
          }
        >
          <MenuRow
            icon="chatbubble-outline"
            label="Converse com o agente"
            sub="Mesmo agente do WhatsApp, com as mesmas ferramentas e memória."
            onPress={() => navigateScreen('chat')}
          />
          <MenuRow
            icon="alarm-outline"
            label="Crie uma rotina"
            sub="Agende tarefas recorrentes ou para um horário."
            onPress={() => navigateScreen('schedules')}
          />
          <MenuRow
            icon="albums-outline"
            label="Publique um mini-app"
            sub="Páginas HTML interativas com persistência."
            onPress={() => navigateScreen('dashboards')}
          />
        </Section>
      ) : null}

      <BriefingBlock ld={briefing} schedules={scheds.data || []} onReload={() => briefing.reload()} />
      <InboxBlock ld={inbox} />
      <RunsBlock
        loading={ov.loading && !ov.data}
        botList={botList}
        botsById={botsById}
        byBot={byBot}
        taskList={taskList}
        onFlow={openFlow}
      />
      <TicketsBlock ld={tickets} botsById={botsById} />

      <View style={s.footRow}>
        <NativeIcon
          sf="bolt.fill"
          fallback="flash"
          size={12}
          color={running.length ? t.ok : t.muted}
        />
        <Text style={[s.foot, { color: t.muted }]}>
          {running.length ? `${running.length} execução(ões) agora` : 'Nenhuma execução agora'} · atualiza sozinho
        </Text>
      </View>
    </Page>
  );
}

// ---------- Aguardando sua decisão ----------
function InboxBlock({ ld }: { ld: ReturnType<typeof useLoad<any>> }) {
  const opsStyles = useOpsStyles();
  const navigateScreen = useNavigateScreen();
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const data = ld.data && !Array.isArray(ld.data) ? ld.data : null;
  if (ld.loading && !data) return <Skeleton rows={2} />;
  const refresh = () => ld.reload();
  const items: { kind: string; d?: any; p?: any; tk?: any }[] = [
    ...(data?.drafts || [])
      .filter((d: any) => d.status !== 'sent' && d.status !== 'cancelled')
      .map((d: any) => ({ kind: 'draft', d })),
    ...(data?.prompts || []).map((p: any) => ({ kind: p.kind === 'nudge' ? 'nudge' : 'prompt', p })),
    ...(data?.nudges || []).map((p: any) => ({ kind: 'nudge', p: { ...p, kind: 'nudge' } })),
    ...(data?.reviewTickets || []).map((tk: any) => ({ kind: 'review', tk })),
  ];
  const count = (k: string) => (k === 'all' ? items.length : items.filter((x) => x.kind === k).length);
  const list = filter === 'all' ? items : items.filter((x) => x.kind === filter);
  const shown = all ? list : list.slice(0, MAX_ITEMS);
  const flows = (data?.waitingWorkflows || []).length;
  return (
    <Section
      icon="file-tray-outline"
      title="Aguardando sua decisão"
      count={items.length}
      countKind={items.length ? 'err' : 'ok'}
      right={
        items.length > 0 || flows > 0 ? (
          <GlassPill
            label="Ver tudo"
            onPress={() => navigateScreen('inbox')}
            style={{ minHeight: 32, paddingHorizontal: 11, paddingVertical: 5 }}
          />
        ) : undefined
      }
    >
      {!items.length ? (
        <Empty
          title="Tudo em dia"
          text={
            flows
              ? `Nenhum rascunho ou aprovação pendente. ${flows} workflow(s) aguardando na Central.`
              : 'Nenhuma aprovação, rascunho ou nudge aguardando sua decisão agora.'
          }
        />
      ) : (
        <>
          <View style={kitStyles.wrap}>
            {FILTERS.filter(([k]) => k === 'all' || count(k)).map(([k, l]) => (
              <Chip
                key={k}
                label={l + (k !== 'all' ? ' ' + count(k) : '')}
                on={filter === k}
                onPress={() => setFilter(k)}
              />
            ))}
          </View>
          <View style={{ gap: 10 }}>
            {shown.map((x) =>
              x.kind === 'draft' ? (
                <DraftCard key={'d' + x.d.id} d={x.d} refresh={refresh} showLog={false} />
              ) : x.kind === 'review' ? (
                <ReviewTicketRow key={'r' + x.tk.id} tk={x.tk} refresh={refresh} />
              ) : (
                <PromptApproval key={'p' + x.p.id} p={x.p} refresh={refresh} />
              ),
            )}
            {!list.length ? <Text style={opsStyles.muted}>Nenhum item neste filtro.</Text> : null}
          </View>
          {list.length > MAX_ITEMS ? (
            <SmallBtn
              block
              label={all ? 'Mostrar menos' : `Mostrar mais ${list.length - MAX_ITEMS}`}
              onPress={() => setAll((v) => !v)}
            />
          ) : null}
        </>
      )}
    </Section>
  );
}

// ---------- Execuções ativas ----------
function RunsBlock({
  loading,
  botList,
  botsById,
  byBot,
  taskList,
  onFlow,
}: {
  loading: boolean;
  botList: any[];
  botsById: Record<string, any>;
  byBot: Record<string, any>;
  taskList: any[];
  onFlow: (id?: string) => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const navigateScreen = useNavigateScreen();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeBots = useMemo(() => {
    const active = botList.filter((b) => byBot[b.id]);
    for (const id of Object.keys(byBot)) if (!botsById[id]) active.push({ id, name: id });
    return active;
  }, [botList, botsById, byBot]);

  const n = activeBots.length;

  useEffect(() => {
    if (n <= 0) return;
    const x = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(x);
  }, [n]);

  if (loading) return <Skeleton rows={2} />;
  const idleCount = Math.max(0, botList.length - activeBots.length);
  const failsToday = taskList.filter((tk) => tk.status === 'error' && sameDay(tk.doneAt)).length;

  return (
    <Section
      icon="pulse-outline"
      title="Execuções ativas"
      live={n ? `${n} ao vivo` : undefined}
      count={n ? undefined : '0 ativas'}
      right={
        <GlassPill
          label="Fluxo"
          icon={{ sf: 'point.3.connected.trianglepath.dotted', fallback: 'git-network-outline' }}
          onPress={() => onFlow()}
          style={{ minHeight: 32, paddingHorizontal: 11, paddingVertical: 5 }}
        />
      }
    >
      {!n ? (
        <Empty
          icon="sparkles-outline"
          tone="muted"
          title="Nenhum bot executando agora"
          text={`${idleCount} bots ociosos e prontos para novas tarefas.`}
        >
          <SmallBtn icon="chatbubble-outline" label="Nova conversa" onPress={() => navigateScreen('chat')} />
        </Empty>
      ) : (
        <View style={{ gap: 8 }}>
          {activeBots.map((b) => {
            const e = byBot[b.id];
            const elapsed = Math.max(0, nowMs - (e.run.started || nowMs));
            const ch = chatIdParam(e.run.chatId);
            return (
              <View
                key={b.id}
                style={[
                  s.run,
                  {
                    backgroundColor: t.sunken,
                    borderColor: (b.color || t.accent) + '66',
                  },
                ]}
              >
                <BotAvatar bot={b} size={38} />
                <View style={{ flex: 1, gap: 1, minWidth: 0 }}>
                  <View style={kitStyles.row}>
                    <Text style={[s.runName, { color: t.text }]} numberOfLines={1}>
                      {b.name}
                    </Text>
                    <Text style={opsStyles.muted}>{dur(elapsed)}</Text>
                  </View>
                  <Text style={{ color: t.text, fontSize: 13 }} numberOfLines={1}>
                    {runLabel(e.run, e.task, e.act, e.chat)}
                  </Text>
                  <Text style={opsStyles.muted} numberOfLines={1}>
                    {[e.count > 1 ? e.count + ' ativas' : '', e.task?.cost ? '$' + e.task.cost.toFixed(2) : '']
                      .filter(Boolean)
                      .join(' · ') || 'em execução'}
                  </Text>
                </View>
                <SmallBtn icon="git-network-outline" onPress={() => onFlow(b.id)} />
                {ch ? (
                  <SmallBtn
                    icon="chatbubble-ellipses-outline"
                    onPress={() => navigateScreen('chat', { chat: ch })}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      )}
      {n > 0 ? (
        <View style={kitStyles.row}>
          <Text style={[opsStyles.muted, { flex: 1 }]}>
            +{idleCount} bots ociosos · {failsToday} {failsToday === 1 ? 'falha' : 'falhas'} hoje
          </Text>
          <SmallBtn label="Ver todos" onPress={() => navigateScreen('bots')} />
        </View>
      ) : null}
    </Section>
  );
}

// ---------- Tickets prioritários ----------
function rankTicket(tk: any) {
  if (tk.interrupted) return 0;
  if (tk.status === 'blocked') return 1;
  if (tk.priority === 'high' && tk.status === 'in_progress') return 2;
  if (tk.priority === 'high') return 3;
  if (tk.status === 'in_progress') return 4;
  return 9;
}

function TicketsBlock({ ld, botsById }: { ld: ReturnType<typeof useLoad<any>>; botsById: Record<string, any> }) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const navigateScreen = useNavigateScreen();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  if (ld.loading && !ld.data) return <Skeleton rows={2} />;
  const all: any[] = Array.isArray(ld.data) ? ld.data : [];
  const list = all
    .filter((tk) => tk.status !== 'done' && rankTicket(tk) < 9)
    .sort(
      (a, b) =>
        rankTicket(a) - rankTicket(b) || new Date(b.updated || 0).getTime() - new Date(a.updated || 0).getTime(),
    );
  const shown = list.slice(0, 5);
  const open = (id: string) => {
    glassHaptic.selection();
    navigateScreen('board', { ticket: id });
  };
  return (
    <Section
      icon="checkbox-outline"
      title="Tickets prioritários"
      count={list.length}
      right={
        <GlassPill
          label="Abrir Board"
          onPress={() => navigateScreen('board')}
          style={{ minHeight: 32, paddingHorizontal: 11, paddingVertical: 5 }}
        />
      }
    >
      {!shown.length ? (
        <Empty
          title="Sem tickets urgentes abertos"
          text="Nenhuma tarefa prioritária, bloqueada ou interrompida no Board."
        >
          <SmallBtn
            icon="add"
            label="Nova tarefa"
            onPress={() => navigateScreen('board', { new: '1' })}
          />
        </Empty>
      ) : (
        <View style={{ gap: 8 }}>
          {shown.map((tk) => {
            const resumable = tk.interrupted && !tk.running;
            const kind =
              tk.interrupted || tk.status === 'blocked'
                ? 'err'
                : tk.status === 'in_progress'
                  ? 'info'
                  : 'muted';
            return (
              <Pressable
                key={tk.id}
                onPress={() => open(tk.id)}
                style={({ pressed }) => [
                  s.tk,
                  { backgroundColor: t.sunken, opacity: pressed ? 0.76 : 1 },
                ]}
              >
                <View style={[s.pri, { backgroundColor: resolvePrioColor(t, tk.priority) }]} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }} numberOfLines={2}>
                    {tk.title}
                  </Text>
                  <View style={kitStyles.wrap}>
                    <Text style={opsStyles.muted}>
                      #{tk.id} · {botsById[tk.bot]?.name || tk.bot || '—'}
                    </Text>
                    <Badge kind={kind as any} small>
                      {tk.interrupted ? 'Interrompida' : ST_LABEL[tk.status] || tk.status}
                    </Badge>
                  </View>
                </View>
                {resumable ? (
                  <SmallBtn
                    variant="warn"
                    icon="play"
                    label="Retomar"
                    busy={busy === tk.id}
                    onPress={async () => {
                      setBusy(tk.id);
                      try {
                        await ops.resumeTicket(tk.id);
                        toast('Retomando ' + tk.id);
                        ld.reload();
                      } catch (e: any) {
                        toast(e.message, 'err');
                      } finally {
                        setBusy('');
                      }
                    }}
                  />
                ) : (
                  <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
                )}
              </Pressable>
            );
          })}
          {list.length > shown.length ? (
            <SmallBtn
              block
              label={`Ver mais ${list.length - shown.length} no Board`}
              onPress={() => navigateScreen('board')}
            />
          ) : null}
        </View>
      )}
    </Section>
  );
}

const s = StyleSheet.create({
  greet: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  footRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 4 },
  foot: { fontSize: 12 },
  run: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  runName: { fontWeight: '700', flexShrink: 1, fontSize: 14.5 },
  tk: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 16 },
  pri: { width: 5, alignSelf: 'stretch', borderRadius: 3, minHeight: 34 },
});
