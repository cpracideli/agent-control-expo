// Board: quadro Kanban de tarefas compartilhado entre você e os bots (porte de pages/Board.jsx).
// No celular as colunas viram seções por status; toque longo troca o status (substitui o arrastar do desktop).
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { theme } from '@/constants/theme';
import { ops } from '@/lib/ops/bridge';
import { ago, useBridgeEvents, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, MenuRow, Sheet, SmallBtn, ToastHost, haptic, kitStyles, useToast } from '@/components/ops/kit';
import { PRIO_KIND, PR_LABEL, RunnerBar, RunnerSheet, STATUSES, ST_ICON, ST_LABEL, TicketDetailSheet, TicketFormSheet } from '@/components/ops/board';

export default function BoardScreen() {
  return <ToastHost><BoardInner /></ToastHost>;
}

const fold = (v: any) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const EMPTY = { q: '', bot: '', prio: '', goals: false };
type Row = { key: string; type: 'head' | 'ticket' | 'more'; st?: string; count?: number; tk?: any };

function BoardInner() {
  const toast = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ ticket?: string; new?: string }>();
  const tickets = useLoad(() => ops.tickets(), [], 10000);
  const runner = useLoad(() => ops.ticketRunner(), [], 10000);
  const bots = useLoad(() => ops.bots(), []);
  const [form, setForm] = useState<any>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [filters, setFilters] = useState(EMPTY);
  const [stFilter, setStFilter] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const [menuFor, setMenuFor] = useState<any>(null);
  const [busy, setBusy] = useState('');
  useBridgeEvents(['task', 'prompt'], () => { tickets.reload(); runner.reload(); });

  const botList: any[] = bots.data || [];
  const all = useMemo(() => (tickets.data || []).map((tk) => (optimistic[tk.id] && optimistic[tk.id] !== tk.status ? { ...tk, status: optimistic[tk.id] } : tk)), [tickets.data, optimistic]);
  const list = useMemo(() => all.filter((tk) => {
    if (filters.goals && !tk.goal) return false;
    if (filters.prio && tk.priority !== filters.prio) return false;
    if (filters.bot === '-' ? Boolean(tk.bot) : filters.bot && tk.bot !== filters.bot) return false;
    const q = fold(filters.q.trim());
    if (q && !fold([tk.id, tk.title, tk.description, tk.botName].join(' ')).includes(q)) return false;
    return true;
  }), [all, filters]);
  const detail = detailId ? all.find((x) => x.id === detailId) : null;
  const active = Boolean(filters.q || filters.bot || filters.prio || filters.goals);

  // Deep link: /board?ticket=ID abre o detalhe; /board?new=1 abre o formulário.
  useEffect(() => {
    const id = params.ticket ? String(params.ticket) : '';
    if (!id || !tickets.data) return;
    if (tickets.data.some((x) => x.id === id)) setDetailId(id); else toast('Tarefa não encontrada.', 'err');
    router.setParams({ ticket: '' } as any);
  }, [params.ticket, tickets.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (params.new) { setForm({}); router.setParams({ new: '' } as any); } }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps

  const reloadAll = () => { tickets.reload(); runner.reload(); };
  const move = async (tk: any, status: string) => {
    if (tk.status === status) return;
    haptic('select');
    setOptimistic((o) => ({ ...o, [tk.id]: status }));
    try { await ops.patchTicket(tk.id, { status }); toast('Tarefa atualizada · ' + ST_LABEL[status]); await tickets.reload(); runner.reload(); }
    catch (e: any) { toast('Não foi possível mover a tarefa' + (e?.message ? ': ' + e.message : ''), 'err'); }
    finally { setOptimistic((o) => { const n = { ...o }; delete n[tk.id]; return n; }); }
  };
  const run = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast(ok); return r; } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  };
  const runTicket = (tk: any) => run('run' + tk.id, () => ops.runTicket(tk.id), 'Bot iniciado na tarefa!').then(reloadAll);
  const resumeTicket = (tk: any) => run('res' + tk.id, () => ops.resumeTicket(tk.id), 'Retomada iniciada!').then(reloadAll);
  const toggleRunner = () => { if (!runner.data) return; const next = !runner.data.enabled; run('toggle', () => ops.saveTicketRunner({ enabled: next }), next ? 'Monitoramento automático ativado' : 'Monitoramento automático desativado').then(() => runner.reload()); };
  const tick = async () => {
    const r = await run('tick', () => ops.tickTicketRunner());
    if (r) { toast(r.started ? `Executando tarefa #${r.ticketId}…` : `Nenhuma tarefa iniciada (${r.reason || 'empty'})`); reloadAll(); }
  };

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const st of STATUSES) {
      if (stFilter && stFilter !== st) continue;
      const col = list.filter((x) => x.status === st);
      if (!col.length) continue;
      out.push({ key: 'h' + st, type: 'head', st, count: col.length });
      const visible = st === 'done' && !showDone ? col.slice(0, 5) : col;
      visible.forEach((tk) => out.push({ key: tk.id, type: 'ticket', tk }));
      if (st === 'done' && col.length > 5) out.push({ key: 'more-done', type: 'more', count: col.length });
    }
    return out;
  }, [list, showDone, stFilter]);

  const renderItem = ({ item: r }: { item: Row }) => {
    if (r.type === 'head') {
      const m = ST_ICON[r.st!];
      return (
        <View style={[kitStyles.row, { marginTop: 10 }]}>
          <View style={[s.stIc, { backgroundColor: m.color + '26' }]}><Ionicons name={m.icon} size={15} color={m.color} /></View>
          <Text style={s.head}>{ST_LABEL[r.st!]}</Text><Badge>{String(r.count)}</Badge>
        </View>
      );
    }
    if (r.type === 'more') return <SmallBtn block label={showDone ? 'Ocultar concluídas' : `Mostrar concluídas (${r.count})`} onPress={() => setShowDone((v) => !v)} />;
    const tk = r.tk;
    const m = ST_ICON[tk.status] || ST_ICON.todo;
    return (
      <Pressable onPress={() => setDetailId(tk.id)} onLongPress={() => { haptic('medium'); setMenuFor(tk); }} delayLongPress={350} style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
        <View style={kitStyles.row}>
          <Text style={s.id}>#{tk.id}{tk.goal ? ' 🎯' : ''}</Text>
          <View style={{ flex: 1 }} />
          {tk.interrupted ? <Badge kind="err">Interrompida</Badge> : null}
          {tk.status !== 'done' ? <Badge kind={PRIO_KIND[tk.priority] || 'muted'}>{PR_LABEL[tk.priority] || tk.priority}</Badge> : null}
          <Pressable hitSlop={8} onPress={() => setMenuFor(tk)} accessibilityLabel="Mudar status"><Ionicons name="swap-horizontal" size={17} color={theme.muted} /></Pressable>
        </View>
        <Text style={s.title} numberOfLines={3}>{tk.title}</Text>
        {tk.goal && tk.nextCheckAt ? <Text style={kitStyles.muted}>⏰ {new Date(tk.nextCheckAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</Text> : null}
        {tk.description ? <Text style={kitStyles.muted} numberOfLines={2}>{tk.description}</Text> : null}
        <View style={kitStyles.row}>
          <Ionicons name={m.icon} size={13} color={m.color} />
          <Text style={[kitStyles.muted, { flex: 1 }]} numberOfLines={1}>{tk.botName || 'Sem bot'} · {ago(tk.updated)}{(tk.comments || []).length ? ' · 💬 ' + tk.comments.length : ''}</Text>
          {tk.running ? <Badge kind="warn">rodando</Badge> : null}
          {tk.interrupted && !tk.running ? <SmallBtn icon="refresh" label="Retomar" busy={busy === 'res' + tk.id} onPress={() => resumeTicket(tk)} /> : null}
          {tk.status === 'todo' && tk.bot && !tk.running ? <SmallBtn icon="play" label="Executar" busy={busy === 'run' + tk.id} onPress={() => runTicket(tk)} /> : null}
        </View>
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <View style={kitStyles.row}>
        <Text style={[kitStyles.muted, { flex: 1 }]}>Quadro compartilhado com os bots. Atribua uma tarefa a um bot e toque em Executar.</Text>
        <SmallBtn variant="primary" icon="add" label="Nova" onPress={() => setForm({})} />
      </View>
      <ErrorLine error={tickets.error} onRetry={() => tickets.reload()} />
      <RunnerBar runner={runner.data} bots={botList} busy={busy} onToggle={toggleRunner} onConfigure={() => setRunnerOpen(true)} onTick={tick} />
      <View style={s.search}>
        <Ionicons name="search" size={15} color={theme.muted} />
        <TextInput value={filters.q} onChangeText={(q) => setFilters({ ...filters, q })} placeholder="Filtrar tarefas" placeholderTextColor={theme.muted} style={{ flex: 1, color: theme.text, paddingVertical: 9 }} clearButtonMode="while-editing" />
        <Pressable hitSlop={8} onPress={() => setFilterOpen(true)} accessibilityLabel="Mais filtros"><Ionicons name="options-outline" size={19} color={active ? theme.accent : theme.muted} /></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label={`Todas ${list.length}`} on={!stFilter} onPress={() => setStFilter('')} />
        {STATUSES.map((st) => <Chip key={st} label={`${ST_LABEL[st]} ${list.filter((x) => x.status === st).length}`} on={stFilter === st} onPress={() => setStFilter(stFilter === st ? '' : st)} />)}
      </ScrollView>
      {active ? (
        <View style={kitStyles.row}>
          <Text style={kitStyles.muted}>{list.length}/{all.length}</Text>
          <SmallBtn icon="close" label="Limpar filtros" onPress={() => setFilters(EMPTY)} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={tickets.data ? (<Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 30 }]}>{all.length ? 'Nenhuma tarefa com esses filtros.' : 'Nenhuma tarefa ainda. Toque em Nova.'}</Text>) : undefined}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={tickets.refreshing} onRefresh={() => { tickets.refresh(); runner.reload(); }} tintColor={theme.accent} />}
      />
      {form ? <TicketFormSheet initial={form} bots={botList} onClose={() => setForm(null)} onSaved={reloadAll} /> : null}
      {detail ? <TicketDetailSheet ticket={detail} onClose={() => setDetailId(null)} onEdit={(tk) => setForm(tk)} onChanged={reloadAll} /> : null}
      {runnerOpen ? <RunnerSheet runner={runner.data} bots={botList} onClose={() => setRunnerOpen(false)} onSaved={() => runner.reload()} /> : null}
      <Sheet visible={Boolean(menuFor)} title={menuFor ? '#' + menuFor.id + ' · Status' : ''} onClose={() => setMenuFor(null)}>
        {menuFor ? STATUSES.filter((st) => st !== menuFor.status).map((st) => (
          <MenuRow key={st} icon={ST_ICON[st].icon} label={ST_LABEL[st]} onPress={() => { const tk = menuFor; setMenuFor(null); move(tk, st); }} />
        )) : null}
        {menuFor ? <MenuRow icon="create-outline" label="Editar" onPress={() => { const tk = menuFor; setMenuFor(null); setForm(tk); }} /> : null}
      </Sheet>
      <Sheet visible={filterOpen} title="Filtros" onClose={() => setFilterOpen(false)}>
        <Text style={s.fl}>Bot</Text>
        <View style={kitStyles.wrap}>
          <Chip label="Todos os bots" on={!filters.bot} onPress={() => setFilters({ ...filters, bot: '' })} />
          <Chip label="Sem bot" on={filters.bot === '-'} onPress={() => setFilters({ ...filters, bot: '-' })} />
          {botList.map((b) => <Chip key={b.id} label={(b.emoji ? b.emoji + ' ' : '') + b.name} on={filters.bot === b.id} onPress={() => setFilters({ ...filters, bot: b.id })} />)}
        </View>
        <Text style={s.fl}>Prioridade</Text>
        <View style={kitStyles.wrap}>
          <Chip label="Todas" on={!filters.prio} onPress={() => setFilters({ ...filters, prio: '' })} />
          {['urgent', 'high', 'medium', 'low'].map((p) => <Chip key={p} label={PR_LABEL[p]} on={filters.prio === p} onPress={() => setFilters({ ...filters, prio: p })} />)}
        </View>
        <View style={kitStyles.wrap}><Chip icon="locate-outline" label="Somente Goals" on={filters.goals} onPress={() => setFilters({ ...filters, goals: !filters.goals })} /></View>
        <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
          <SmallBtn label="Limpar" onPress={() => setFilters(EMPTY)} />
          <SmallBtn variant="primary" label="Aplicar" onPress={() => setFilterOpen(false)} />
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  head: { color: theme.text, fontWeight: '800', fontSize: 15 },
  stIc: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  card: { gap: 6, padding: 12, borderRadius: 14, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  id: { color: theme.muted, fontSize: 12.5, fontWeight: '700' },
  title: { color: theme.text, fontSize: 15.5, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.cardAlt },
  fl: { color: theme.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: 4 },
});
