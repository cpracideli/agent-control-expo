// Board: quadro Kanban de tarefas compartilhado entre você e os bots (Liquid Glass iOS 26).
// Busca inline estilo iOS, SegmentedControl para status, cards inset grouped e detalhe/edição em Sheet com grabber.
import { withStagger } from '@/components/motion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Card, GlassPill, SegmentedControl } from '@/components/ui';
import { ops } from '@/lib/ops/bridge';
import { ago, useBridgeEvents, useLoad } from '@/lib/ops/util';
import {
  Badge,
  Chip,
  ErrorLine,
  MenuRow,
  Sheet,
  SmallBtn,
  ToastHost,
  iconToSf,
  kitStyles,
  useOpsStyles,
  useToast,
} from '@/components/ops/kit';
import {
  PRIO_KIND,
  PR_LABEL,
  RunnerBar,
  RunnerSheet,
  STATUSES,
  ST_LABEL,
  TicketDetailSheet,
  TicketFormSheet,
  resolveStatusMeta,
} from '@/components/ops/board';

export default function BoardScreen() {
  return (
    <ToastHost>
      <BoardInner />
    </ToastHost>
  );
}

const fold = (v: any) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const EMPTY = { q: '', bot: '', prio: '', goals: false };
type Row = { key: string; type: 'head' | 'ticket' | 'more'; st?: string; count?: number; tk?: any };
type SegKey = 'all' | 'in_progress' | 'todo' | 'done';

function BoardInner() {
  const t = useTheme();
  const opsStyles = useOpsStyles();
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
  const [stFilter, setStFilter] = useState<string>('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const [menuFor, setMenuFor] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const formTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (formTimerRef.current) clearTimeout(formTimerRef.current);
    },
    [],
  );
  const openFormAfterClose = useCallback((tk: any) => {
    if (formTimerRef.current) clearTimeout(formTimerRef.current);
    formTimerRef.current = setTimeout(() => {
      formTimerRef.current = null;
      setForm(tk);
    }, 300);
  }, []);
  useBridgeEvents(['task', 'prompt'], () => {
    tickets.reload();
    runner.reload();
  });

  const botList: any[] = Array.isArray(bots.data) ? bots.data : [];
  const all = useMemo(
    () =>
      (Array.isArray(tickets.data) ? tickets.data : []).map((tk) =>
        optimistic[tk.id] && optimistic[tk.id] !== tk.status ? { ...tk, status: optimistic[tk.id] } : tk,
      ),
    [tickets.data, optimistic],
  );

  const list = useMemo(
    () =>
      all.filter((tk) => {
        if (filters.goals && !tk.goal) return false;
        if (filters.prio && tk.priority !== filters.prio) return false;
        if (filters.bot === '-' ? Boolean(tk.bot) : filters.bot && tk.bot !== filters.bot) return false;
        const q = fold(filters.q.trim());
        if (q && !fold([tk.id, tk.title, tk.description, tk.botName].join(' ')).includes(q)) return false;
        return true;
      }),
    [all, filters],
  );

  const detail = detailId ? all.find((x) => x.id === detailId) : null;
  const active = Boolean(filters.q || filters.bot || filters.prio || filters.goals);

  // Deep link: /board?ticket=ID abre o detalhe; /board?new=1 abre o formulário.
  useEffect(() => {
    const id = params.ticket ? String(params.ticket) : '';
    if (!id || !Array.isArray(tickets.data)) return;
    const exists = tickets.data.some((x) => x.id === id);
    const raf = requestAnimationFrame(() => {
      router.setParams({ ticket: '' } as any);
      if (exists) setDetailId(id);
      else toast('Tarefa não encontrada.', 'err');
    });
    return () => cancelAnimationFrame(raf);
  }, [params.ticket, tickets.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!params.new) return;
    const raf = requestAnimationFrame(() => {
      router.setParams({ new: '' } as any);
      setForm({});
    });
    return () => cancelAnimationFrame(raf);
  }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps

  const reloadAll = () => {
    tickets.reload();
    runner.reload();
  };

  const move = async (tk: any, status: string) => {
    if (tk.status === status) return;
    glassHaptic.selection();
    setOptimistic((o) => ({ ...o, [tk.id]: status }));
    try {
      await ops.patchTicket(tk.id, { status });
      toast('Tarefa atualizada · ' + ST_LABEL[status]);
      await tickets.reload();
      runner.reload();
    } catch (e: any) {
      toast('Não foi possível mover a tarefa' + (e?.message ? ': ' + e.message : ''), 'err');
    } finally {
      setOptimistic((o) => {
        const n = { ...o };
        delete n[tk.id];
        return n;
      });
    }
  };

  const run = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(ok);
      return r;
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const runTicket = (tk: any) =>
    run('run' + tk.id, () => ops.runTicket(tk.id), 'Bot iniciado na tarefa!').then(reloadAll);
  const resumeTicket = (tk: any) =>
    run('res' + tk.id, () => ops.resumeTicket(tk.id), 'Retomada iniciada!').then(reloadAll);
  const toggleRunner = () => {
    if (!runner.data) return;
    const next = !runner.data.enabled;
    run(
      'toggle',
      () => ops.saveTicketRunner({ enabled: next }),
      next ? 'Monitoramento automático ativado' : 'Monitoramento automático desativado',
    ).then(() => runner.reload());
  };
  const tick = async () => {
    const r = await run('tick', () => ops.tickTicketRunner());
    if (r) {
      toast(r.started ? `Executando tarefa #${r.ticketId}…` : `Nenhuma tarefa iniciada (${r.reason || 'empty'})`);
      reloadAll();
    }
  };

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const st of STATUSES) {
      if (stFilter && stFilter !== st) continue;
      const col = list.filter((x) => x.status === st);
      if (!col.length) continue;
      out.push({ key: 'h' + st, type: 'head', st, count: col.length });
      const visible = st === 'done' && !showDone && stFilter !== 'done' ? col.slice(0, 5) : col;
      visible.forEach((tk) => out.push({ key: tk.id, type: 'ticket', tk }));
      if (st === 'done' && col.length > 5 && stFilter !== 'done') {
        out.push({ key: 'more-done', type: 'more', count: col.length });
      }
    }
    return out;
  }, [list, showDone, stFilter]);

  const segValue: SegKey =
    stFilter === 'in_progress' || stFilter === 'todo' || stFilter === 'done' ? stFilter : 'all';

  const reviewCount = list.filter((x) => x.status === 'review').length;
  const blockedCount = list.filter((x) => x.status === 'blocked').length;

  const renderItem = ({ item: r }: { item: Row }) => {
    if (r.type === 'head') {
      const m = resolveStatusMeta(t, r.st!);
      return (
        <View style={[kitStyles.row, { marginTop: 10, paddingHorizontal: 4 }]}>
          <View style={[s.stIc, { backgroundColor: m.color + '22' }]}>
            <NativeIcon sf={iconToSf(m.icon)} fallback={m.icon} size={14} color={m.color} weight="semibold" />
          </View>
          <Text style={[s.head, { color: t.text }]}>{ST_LABEL[r.st!]}</Text>
          <Badge>{String(r.count)}</Badge>
        </View>
      );
    }
    if (r.type === 'more') {
      return (
        <SmallBtn
          block
          label={showDone ? 'Ocultar concluídas' : `Mostrar concluídas (${r.count})`}
          onPress={() => setShowDone((v) => !v)}
        />
      );
    }
    const tk = r.tk;
    const m = resolveStatusMeta(t, tk.status);
    return (
      <Pressable
        onPress={() => {
          glassHaptic.selection();
          setDetailId(tk.id);
        }}
        onLongPress={() => {
          glassHaptic.medium();
          setMenuFor(tk);
        }}
        delayLongPress={320}
        style={({ pressed }) => ({ opacity: pressed ? 0.82 : 1 })}
      >
        <Card style={{ gap: 7 }}>
          <View style={kitStyles.row}>
            <Text style={[s.id, { color: t.muted }]}>#{tk.id}</Text>
            {tk.goal ? (
              <Badge kind="info">Goal</Badge>
            ) : null}
            <View style={{ flex: 1 }} />
            {tk.interrupted ? <Badge kind="err">Interrompida</Badge> : null}
            {tk.status !== 'done' ? (
              <Badge kind={PRIO_KIND[tk.priority] || 'muted'}>{PR_LABEL[tk.priority] || tk.priority}</Badge>
            ) : null}
            <Pressable
              hitSlop={8}
              onPress={() => {
                glassHaptic.light();
                setMenuFor(tk);
              }}
              accessibilityLabel="Mudar status"
            >
              <NativeIcon sf="arrow.left.arrow.right" fallback="swap-horizontal" size={16} color={t.muted} />
            </Pressable>
          </View>

          <Text style={[s.title, { color: t.text }]} numberOfLines={3}>
            {tk.title}
          </Text>

          {tk.goal && tk.nextCheckAt ? (
            <View style={kitStyles.row}>
              <NativeIcon sf="clock" fallback="time-outline" size={13} color={t.muted} />
              <Text style={opsStyles.muted}>
                {new Date(tk.nextCheckAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </Text>
            </View>
          ) : null}

          {tk.description ? (
            <Text style={opsStyles.muted} numberOfLines={2}>
              {tk.description}
            </Text>
          ) : null}

          <View style={kitStyles.row}>
            <NativeIcon sf={iconToSf(m.icon)} fallback={m.icon} size={13} color={m.color} />
            <Text style={[opsStyles.muted, { flex: 1 }]} numberOfLines={1}>
              {tk.botName || 'Sem bot'} · {ago(tk.updated)}
            </Text>
            {(tk.comments || []).length ? (
              <View style={s.commentPill}>
                <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={12} color={t.muted} />
                <Text style={opsStyles.muted}>{tk.comments.length}</Text>
              </View>
            ) : null}
            {tk.running ? <Badge kind="warn">rodando</Badge> : null}
            {tk.interrupted && !tk.running ? (
              <SmallBtn
                icon="refresh"
                label="Retomar"
                busy={busy === 'res' + tk.id}
                onPress={() => resumeTicket(tk)}
              />
            ) : null}
            {tk.status === 'todo' && tk.bot && !tk.running ? (
              <SmallBtn
                icon="play"
                label="Executar"
                busy={busy === 'run' + tk.id}
                onPress={() => runTicket(tk)}
              />
            ) : null}
          </View>
        </Card>
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <Text style={[opsStyles.muted, { flex: 1 }]}>
          Quadro compartilhado com os bots. Atribua uma tarefa e toque em Executar.
        </Text>
        <GlassPill
          label="Nova"
          icon={{ sf: 'plus', fallback: 'add', color: t.accent }}
          onPress={() => setForm({})}
        />
      </View>
      <ErrorLine error={tickets.error} onRetry={() => tickets.reload()} />
      <RunnerBar
        runner={runner.data}
        bots={botList}
        busy={busy}
        onToggle={toggleRunner}
        onConfigure={() => setRunnerOpen(true)}
        onTick={tick}
      />
      <View style={[s.search, { backgroundColor: t.sunken }]}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={15} color={t.muted} />
        <TextInput
          value={filters.q}
          onChangeText={(q) => setFilters({ ...filters, q })}
          placeholder="Buscar tarefas"
          placeholderTextColor={t.muted}
          selectionColor={t.accent}
          style={{ flex: 1, color: t.text, paddingVertical: 10, fontSize: 15 }}
          clearButtonMode="while-editing"
        />
        <Pressable
          hitSlop={8}
          onPress={() => {
            glassHaptic.light();
            setFilterOpen(true);
          }}
          accessibilityLabel="Mais filtros"
        >
          <NativeIcon
            sf="slider.horizontal.3"
            fallback="options-outline"
            size={18}
            color={active ? t.accent : t.muted}
          />
        </Pressable>
      </View>

      <SegmentedControl<SegKey>
        options={[
          { value: 'all', label: 'Todas' },
          { value: 'in_progress', label: 'Andamento' },
          { value: 'todo', label: 'A fazer' },
          { value: 'done', label: 'Concluído' },
        ]}
        value={segValue}
        onChange={(v) => setStFilter(v === 'all' ? '' : v)}
      />

      {reviewCount > 0 || blockedCount > 0 || stFilter === 'review' || stFilter === 'blocked' ? (
        <View style={kitStyles.wrap}>
          {reviewCount > 0 || stFilter === 'review' ? (
            <Chip
              icon="eye-outline"
              label={`Em revisão ${reviewCount}`}
              on={stFilter === 'review'}
              onPress={() => setStFilter(stFilter === 'review' ? '' : 'review')}
            />
          ) : null}
          {blockedCount > 0 || stFilter === 'blocked' ? (
            <Chip
              icon="warning-outline"
              label={`Bloqueado ${blockedCount}`}
              on={stFilter === 'blocked'}
              onPress={() => setStFilter(stFilter === 'blocked' ? '' : 'blocked')}
            />
          ) : null}
        </View>
      ) : null}

      {active ? (
        <View style={kitStyles.row}>
          <Text style={opsStyles.muted}>
            {list.length}/{all.length}
          </Text>
          <SmallBtn icon="close" label="Limpar filtros" onPress={() => setFilters(EMPTY)} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={header}
        ListEmptyComponent={
          tickets.data ? (
            <Text style={[opsStyles.muted, { textAlign: 'center', marginTop: 30 }]}>
              {all.length ? 'Nenhuma tarefa com esses filtros.' : 'Nenhuma tarefa ainda. Toque em Nova.'}
            </Text>
          ) : undefined
        }
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={tickets.refreshing}
            onRefresh={() => {
              tickets.refresh();
              runner.reload();
            }}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
      />

      {form ? (
        <TicketFormSheet initial={form} bots={botList} onClose={() => setForm(null)} onSaved={reloadAll} />
      ) : null}
      {detail ? (
        <TicketDetailSheet
          ticket={detail}
          onClose={() => setDetailId(null)}
          onEdit={(tk) => openFormAfterClose(tk)}
          onChanged={reloadAll}
        />
      ) : null}
      {runnerOpen ? (
        <RunnerSheet
          runner={runner.data}
          bots={botList}
          onClose={() => setRunnerOpen(false)}
          onSaved={() => runner.reload()}
        />
      ) : null}

      <Sheet
        visible={Boolean(menuFor)}
        title={menuFor ? '#' + menuFor.id + ' · Status' : ''}
        onClose={() => setMenuFor(null)}
      >
        {menuFor
          ? STATUSES.filter((st) => st !== menuFor.status).map((st) => (
              <MenuRow
                key={st}
                icon={resolveStatusMeta(t, st).icon}
                label={ST_LABEL[st]}
                onPress={() => {
                  const tk = menuFor;
                  setMenuFor(null);
                  move(tk, st);
                }}
              />
            ))
          : null}
        {menuFor ? (
          <MenuRow
            icon="create-outline"
            label="Editar"
            onPress={() => {
              const tk = menuFor;
              setMenuFor(null);
              openFormAfterClose(tk);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet visible={filterOpen} title="Filtros" onClose={() => setFilterOpen(false)}>
        <Text style={[s.fl, { color: t.muted }]}>Bot</Text>
        <View style={kitStyles.wrap}>
          <Chip label="Todos os bots" on={!filters.bot} onPress={() => setFilters({ ...filters, bot: '' })} />
          <Chip label="Sem bot" on={filters.bot === '-'} onPress={() => setFilters({ ...filters, bot: '-' })} />
          {botList.map((b) => (
            <Chip
              key={b.id}
              label={b.name}
              on={filters.bot === b.id}
              onPress={() => setFilters({ ...filters, bot: b.id })}
            />
          ))}
        </View>
        <Text style={[s.fl, { color: t.muted }]}>Prioridade</Text>
        <View style={kitStyles.wrap}>
          <Chip label="Todas" on={!filters.prio} onPress={() => setFilters({ ...filters, prio: '' })} />
          {['urgent', 'high', 'medium', 'low'].map((p) => (
            <Chip
              key={p}
              label={PR_LABEL[p]}
              on={filters.prio === p}
              onPress={() => setFilters({ ...filters, prio: p })}
            />
          ))}
        </View>
        <View style={kitStyles.wrap}>
          <Chip
            icon="locate-outline"
            label="Somente Goals"
            on={filters.goals}
            onPress={() => setFilters({ ...filters, goals: !filters.goals })}
          />
        </View>
        <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 6 }]}>
          <SmallBtn label="Limpar" onPress={() => setFilters(EMPTY)} />
          <SmallBtn variant="primary" label="Aplicar" onPress={() => setFilterOpen(false)} />
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  head: { fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  stIc: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  id: { fontSize: 12.5, fontWeight: '600' },
  title: { fontSize: 15.5, fontWeight: '600', letterSpacing: -0.15, lineHeight: 21 },
  commentPill: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, borderRadius: 14 },
  fl: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },
});
