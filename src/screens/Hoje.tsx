// Central "Hoje": Briefing Diário, Aguardando sua decisão (Action Inbox), Execuções ativas e Tickets prioritários.
// Porte de pages/Hoje.jsx (+ dados montados em pages/Command.jsx).
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { theme } from '@/constants/theme';
import { ops } from '@/lib/ops/bridge';
import { dur, sameDay, useBridgeEvents, useLoad, chatIdParam } from '@/lib/ops/util';
import { Badge, Chip, Empty, ErrorLine, MenuRow, Page, Section, Skeleton, SmallBtn, ToastHost, kitStyles, useToast } from '@/components/ops/kit';
import { DraftCard, PromptApproval, ReviewTicketRow, prioColor } from '@/components/ops/inbox';
import BriefingBlock from '@/components/ops/briefing';
import BotAvatar from '@/components/ops/BotAvatar';
import ReliabilityLight, { useReliability } from '@/components/ops/ReliabilityLight';

const SYS_PROMPT_RE = /^(Você está conversando com o usuário|IMPORTANTE:\s*agora você atende um PEDIDO DE OUTRO BOT|\[Pedido do bot |\[Contexto recuperado automaticamente|\[Conversa em grupo:)/i;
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
  return <ToastHost><HojeInner onOpenFlow={onOpenFlow} /></ToastHost>;
}

const FILTERS: [string, string][] = [['all', 'Todos'], ['draft', 'Rascunhos'], ['prompt', 'Aprovações'], ['nudge', 'Nudges'], ['review', 'Revisão']];
const MAX_ITEMS = 4;
const ST_LABEL: Record<string, string> = { todo: 'A fazer', in_progress: 'Em andamento', review: 'Em revisão', blocked: 'Bloqueada', done: 'Concluída' };

function HojeInner({ onOpenFlow }: { onOpenFlow?: (botId?: string) => void }) {
  const router = useRouter();
  const toast = useToast();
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
  useEffect(() => { AsyncStorage.getItem('acp_onboard_dismissed').then((v) => setOnboardDismissed(v === '1')); }, []);
  useBridgeEvents(['draft', 'prompt', 'task'], () => { inbox.reload(); tasks.reload(); });

  const refreshAll = async () => {
    await Promise.all([bots, ov, activity, chats, tasks, tickets, scheds, inbox, briefing].map((l) => l.reload()));
    rel.load(true);
  };
  const [pulling, setPulling] = useState(false);

  const taskList: any[] = Array.isArray(tasks.data) ? tasks.data : [];
  const running: any[] = ov.data?.running || [];
  const botList: any[] = Array.isArray(bots.data) ? bots.data : [];
  const botsById = useMemo(() => Object.fromEntries(botList.map((b) => [b.id, b])), [botList]);
  const byBot = useMemo(() => {
    const chatById: Record<string, any> = {};
    for (const c of Array.isArray(chats.data) ? chats.data : []) chatById[c.id] = c;
    const actByChat: Record<string, any> = {};
    for (const a of Array.isArray(activity.data) ? activity.data : []) if (a.kind === 'running' && a.chatId) actByChat[a.chatId] = a;
    const m: Record<string, any> = {};
    for (const r of running) {
      const task = taskList.find((tk) => tk.chatId === r.chatId);
      const act = actByChat[r.chatId];
      const chat = chatById[r.chatId];
      const id = r.bot || task?.bot || act?.bot || chat?.bot || 'default';
      if (!m[id]) m[id] = { run: r, task, act, chat, count: 1 };
      else {
        m[id].count += 1;
        if ((r.started || 0) >= (m[id].run?.started || 0)) Object.assign(m[id], { run: r, task: task || m[id].task, act: act || m[id].act, chat: chat || m[id].chat });
      }
    }
    return m;
  }, [running, taskList, activity.data, chats.data]);

  const now = new Date();
  const h = now.getHours();
  const greet = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const first = String(me.data?.name || '').trim().split(/\s+/)[0];

  const openFlow = (botId?: string) => onOpenFlow ? onOpenFlow(botId) : router.push({ pathname: '/command', params: { tab: 'flow', ...(botId ? { botId } : {}) } } as any);

  return (
    <Page refreshing={pulling} onRefresh={async () => { setPulling(true); await refreshAll(); setPulling(false); }}>
      <View style={{ gap: 2 }}>
        <Text style={s.greet}>{greet}{first ? ', ' + first : ''}</Text>
        <Text style={kitStyles.muted}>Central Hoje · {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
      </View>
      <ReliabilityLight data={rel.data} setData={rel.setData} onChanged={() => rel.load(true)} />
      <ErrorLine error={ov.error && 'Ponte: ' + ov.error} onRetry={() => ov.reload()} />
      {!onboardDismissed ? (
        <Section icon="sparkles-outline" title="Comece por aqui" right={<Pressable hitSlop={8} onPress={() => { setOnboardDismissed(true); AsyncStorage.setItem('acp_onboard_dismissed', '1'); }}><Ionicons name="close" size={18} color={theme.muted} /></Pressable>}>
          <MenuRow icon="chatbubble-outline" label="Converse com o agente" sub="Mesmo agente do WhatsApp, com as mesmas ferramentas e memória." onPress={() => router.push('/chat' as any)} />
          <MenuRow icon="alarm-outline" label="Crie uma rotina" sub="Agende tarefas recorrentes ou para um horário." onPress={() => router.push('/schedules' as any)} />
          <MenuRow icon="albums-outline" label="Publique um mini-app" sub="Páginas HTML interativas com persistência." onPress={() => router.push('/dashboards' as any)} />
        </Section>
      ) : null}
      <BriefingBlock ld={briefing} schedules={scheds.data || []} onReload={() => briefing.reload()} />
      <InboxBlock ld={inbox} />
      <RunsBlock loading={ov.loading && !ov.data} botList={botList} botsById={botsById} byBot={byBot} taskList={taskList} onFlow={openFlow} />
      <TicketsBlock ld={tickets} botsById={botsById} />
      <Text style={s.foot}>⚡ {running.length ? `${running.length} execução(ões) agora` : 'Nenhuma execução agora'} · atualiza sozinho</Text>
    </Page>
  );
}

// ---------- Aguardando sua decisão ----------
function InboxBlock({ ld }: { ld: ReturnType<typeof useLoad<any>> }) {
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const data = ld.data && !Array.isArray(ld.data) ? ld.data : null;
  if (ld.loading && !data) return <Skeleton rows={2} />;
  const refresh = () => ld.reload();
  const items: { kind: string; d?: any; p?: any; tk?: any }[] = [
    ...(data?.drafts || []).filter((d: any) => d.status !== 'sent' && d.status !== 'cancelled').map((d: any) => ({ kind: 'draft', d })),
    ...(data?.prompts || []).map((p: any) => ({ kind: p.kind === 'nudge' ? 'nudge' : 'prompt', p })),
    ...(data?.nudges || []).map((p: any) => ({ kind: 'nudge', p: { ...p, kind: 'nudge' } })),
    ...(data?.reviewTickets || []).map((tk: any) => ({ kind: 'review', tk })),
  ];
  const count = (k: string) => (k === 'all' ? items.length : items.filter((x) => x.kind === k).length);
  const list = filter === 'all' ? items : items.filter((x) => x.kind === filter);
  const shown = all ? list : list.slice(0, MAX_ITEMS);
  const flows = (data?.waitingWorkflows || []).length;
  return (
    <Section icon="file-tray-outline" title="Aguardando sua decisão" count={items.length} countKind={items.length ? 'err' : 'ok'}
      right={items.length > 0 || flows > 0 ? <SmallBtn label="Ver tudo" onPress={() => router.push('/inbox' as any)} /> : undefined}>
      {!items.length ? (
        <Empty title="Tudo em dia" text={flows ? `Nenhum rascunho ou aprovação pendente. ${flows} workflow(s) aguardando na Central.` : 'Nenhuma aprovação, rascunho ou nudge aguardando sua decisão agora.'} />
      ) : (
        <>
          <View style={kitStyles.wrap}>
            {FILTERS.filter(([k]) => k === 'all' || count(k)).map(([k, l]) => <Chip key={k} label={l + (k !== 'all' ? ' ' + count(k) : '')} on={filter === k} onPress={() => setFilter(k)} />)}
          </View>
          <View style={{ gap: 10 }}>
            {shown.map((x) => (x.kind === 'draft' ? <DraftCard key={'d' + x.d.id} d={x.d} refresh={refresh} showLog={false} />
              : x.kind === 'review' ? <ReviewTicketRow key={'r' + x.tk.id} tk={x.tk} refresh={refresh} />
                : <PromptApproval key={'p' + x.p.id} p={x.p} refresh={refresh} />))}
            {!list.length ? <Text style={kitStyles.muted}>Nenhum item neste filtro.</Text> : null}
          </View>
          {list.length > MAX_ITEMS ? <SmallBtn block label={all ? 'Mostrar menos' : `Mostrar mais ${list.length - MAX_ITEMS}`} onPress={() => setAll((v) => !v)} /> : null}
        </>
      )}
    </Section>
  );
}

// ---------- Execuções ativas ----------
function RunsBlock({ loading, botList, botsById, byBot, taskList, onFlow }: { loading: boolean; botList: any[]; botsById: Record<string, any>; byBot: Record<string, any>; taskList: any[]; onFlow: (id?: string) => void }) {
  const router = useRouter();
  const [, tick] = useState(0);
  useEffect(() => { const x = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(x); }, []);
  if (loading) return <Skeleton rows={2} />;
  const activeBots = botList.filter((b) => byBot[b.id]);
  for (const id of Object.keys(byBot)) if (!botsById[id]) activeBots.push({ id, name: id });
  const n = activeBots.length;
  const idleCount = Math.max(0, botList.length - activeBots.length);
  const failsToday = taskList.filter((tk) => tk.status === 'error' && sameDay(tk.doneAt)).length;
  return (
    <Section icon="pulse-outline" title="Execuções ativas" live={n ? `${n} ao vivo` : undefined} count={n ? undefined : '0 ativas'}
      right={<SmallBtn icon="git-network-outline" label="Fluxo" onPress={() => onFlow()} />}>
      {!n ? (
        <Empty icon="sparkles-outline" tone="muted" title="Nenhum bot executando agora" text={`${idleCount} bots ociosos e prontos para novas tarefas.`}>
          <SmallBtn icon="chatbubble-outline" label="Nova conversa" onPress={() => router.push('/chat' as any)} />
        </Empty>
      ) : (
        <View style={{ gap: 8 }}>
          {activeBots.map((b) => {
            const e = byBot[b.id];
            const elapsed = Math.max(0, Date.now() - (e.run.started || Date.now()));
            const ch = chatIdParam(e.run.chatId);
            return (
              <View key={b.id} style={[s.run, { borderColor: (b.color || theme.accent) + '88' }]}>
                <BotAvatar bot={b} size={38} />
                <View style={{ flex: 1, gap: 1 }}>
                  <View style={kitStyles.row}><Text style={s.runName} numberOfLines={1}>{b.name}</Text><Text style={kitStyles.muted}>{dur(elapsed)}</Text></View>
                  <Text style={{ color: theme.text, fontSize: 13 }} numberOfLines={1}>{runLabel(e.run, e.task, e.act, e.chat)}</Text>
                  <Text style={kitStyles.muted} numberOfLines={1}>{[e.count > 1 ? e.count + ' ativas' : '', e.task?.cost ? '$' + e.task.cost.toFixed(2) : ''].filter(Boolean).join(' · ') || 'em execução'}</Text>
                </View>
                <SmallBtn icon="git-network-outline" onPress={() => onFlow(b.id)} />
                {ch ? <SmallBtn icon="chatbubble-ellipses-outline" onPress={() => router.push({ pathname: '/chat', params: { chat: ch } } as any)} /> : null}
              </View>
            );
          })}
        </View>
      )}
      {n > 0 ? (
        <View style={kitStyles.row}>
          <Text style={[kitStyles.muted, { flex: 1 }]}>+{idleCount} bots ociosos · {failsToday} {failsToday === 1 ? 'falha' : 'falhas'} hoje</Text>
          <SmallBtn label="Ver todos" onPress={() => router.push('/bots' as any)} />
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
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  if (ld.loading && !ld.data) return <Skeleton rows={2} />;
  const all: any[] = Array.isArray(ld.data) ? ld.data : [];
  const list = all.filter((tk) => tk.status !== 'done' && rankTicket(tk) < 9)
    .sort((a, b) => rankTicket(a) - rankTicket(b) || new Date(b.updated || 0).getTime() - new Date(a.updated || 0).getTime());
  const shown = list.slice(0, 5);
  const open = (id: string) => router.push({ pathname: '/board', params: { ticket: id } } as any);
  return (
    <Section icon="checkbox-outline" title="Tickets prioritários" count={list.length} right={<SmallBtn label="Abrir Board" onPress={() => router.push('/board' as any)} />}>
      {!shown.length ? (
        <Empty title="Sem tickets urgentes abertos" text="Nenhuma tarefa prioritária, bloqueada ou interrompida no Board.">
          <SmallBtn icon="add" label="Nova tarefa" onPress={() => router.push({ pathname: '/board', params: { new: '1' } } as any)} />
        </Empty>
      ) : (
        <View style={{ gap: 8 }}>
          {shown.map((tk) => {
            const resumable = tk.interrupted && !tk.running;
            const kind = tk.interrupted || tk.status === 'blocked' ? 'err' : tk.status === 'in_progress' ? 'info' : 'muted';
            return (
              <Pressable key={tk.id} onPress={() => open(tk.id)} style={({ pressed }) => [s.tk, pressed && { opacity: 0.7 }]}>
                <View style={[s.pri, { backgroundColor: prioColor(tk.priority) }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={2}>{tk.title}</Text>
                  <View style={kitStyles.wrap}>
                    <Text style={kitStyles.muted}>#{tk.id} · {botsById[tk.bot]?.name || tk.bot || '—'}</Text>
                    <Badge kind={kind as any} small>{tk.interrupted ? 'Interrompida' : ST_LABEL[tk.status] || tk.status}</Badge>
                  </View>
                </View>
                {resumable
                  ? <SmallBtn variant="warn" icon="play" label="Retomar" busy={busy === tk.id} onPress={async () => {
                    setBusy(tk.id);
                    try { await ops.resumeTicket(tk.id); toast('Retomando ' + tk.id); ld.reload(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
                  }} />
                  : <Ionicons name="chevron-forward" size={18} color={theme.muted} />}
              </Pressable>
            );
          })}
          {list.length > shown.length ? <SmallBtn block label={`Ver mais ${list.length - shown.length} no Board`} onPress={() => router.push('/board' as any)} /> : null}
        </View>
      )}
    </Section>
  );
}

const s = StyleSheet.create({
  greet: { color: theme.text, fontSize: 26, fontWeight: '800' },
  foot: { color: theme.muted, fontSize: 12, textAlign: 'center', marginTop: 4 },
  run: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1 },
  runName: { color: theme.text, fontWeight: '800', flexShrink: 1 },
  tk: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: theme.cardAlt },
  pri: { width: 6, alignSelf: 'stretch', borderRadius: 3, minHeight: 34 },
});
