// "Fluxo ao vivo": traces de execução (bots, delegações, tasks, conselhos, failover e tools) em tempo real.
// Porte de pages/TraceFlow.jsx: lista com busca/filtros, grafo e waterfall por processamento,
// escopo de conversa (agregado) x processamento, SSE /bridge/traces/events, detalhe de span em folha inferior.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Card, SegmentedControl } from '@/components/ui';
import { Badge, Chip, Empty, ErrorLine, IconBtn, MenuRow, Sheet, Skeleton, SmallBtn, confirmAsk, mono, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { SseState, openTraceEvents, tracesApi } from '@/lib/command/api';
import type { TraceRoute } from '@/lib/command/route';
import { useNavigateScreen } from '@/lib/ops/nav';
import {
  SOURCE_LABEL, STATUS_LABEL, TOOL_GROUP_PREFIX, applySpanEventToDetail, buildConversationAggregate, compactGraphSpans,
  formatClockTime, formatCost, formatDur, formatRelTime, mergeTraceList, patchTraceSummary, traceDuration, traceTitle, upsertTraceSummary,
} from '@/lib/command/traceTree';
import { StatusDot, spanDisplayName, statusBadgeKind, trunc } from './common';
import TraceGraph from './TraceGraph';
import { ConversationWaterfall, TraceWaterfall } from './Waterfall';
import { SpanDetailContent, ToolGroupDetailContent } from './SpanDetail';

const COMPACT_KEY = 'acp_trace_graph_compact';
const WIDE = 900;

const VIEW_OPTIONS: { value: 'graph' | 'waterfall'; label: string }[] = [
  { value: 'graph', label: 'Grafo' },
  { value: 'waterfall', label: 'Waterfall' },
];

const SCOPE_OPTIONS: { value: 'chat' | 'run'; label: string }[] = [
  { value: 'chat', label: 'Conversa' },
  { value: 'run', label: 'Processamento' },
];

type Props = {
  bots: any[];
  chatId: string;
  scope: 'run' | 'chat';
  initialTraceId: string;
  focusBotId: string;
  onRouteChange: (next: Omit<TraceRoute, 'tab'>) => void;
  onRunningCountChange?: (n: number) => void;
};

export default function TraceFlow({ bots, chatId = '', scope = 'run', initialTraceId = '', focusBotId = '', onRouteChange, onRunningCountChange }: Props) {
  const t = useTheme();
  const navigateScreen = useNavigateScreen();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const mobile = !wide;

  const isChatMode = Boolean(chatId);
  const effectiveScope: 'run' | 'chat' = isChatMode ? (scope === 'run' ? 'run' : 'chat') : 'run';

  const [traces, setTraces] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sseState, setSseState] = useState<SseState>('connecting');
  const [filter, setFilter] = useState<'all' | 'running' | 'error'>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'graph' | 'waterfall'>(() => (wide ? 'graph' : 'waterfall'));
  const [selectedId, setSelectedId] = useState(initialTraceId || '');
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailsById, setDetailsById] = useState<Record<string, any>>({});
  const [convDetailsLoading, setConvDetailsLoading] = useState(false);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);
  const [compact, setCompact] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [clearing, setClearing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [chatTitleHint, setChatTitleHint] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const selectedIdRef = useRef(selectedId);
  const chatIdRef = useRef(chatId);
  const traceIdsRef = useRef(new Set<string>());
  const detailsByIdRef = useRef(detailsById);
  const detailRef = useRef(detail);
  const focusAppliedRef = useRef('');

  useEffect(() => {
    selectedIdRef.current = selectedId;
    chatIdRef.current = chatId;
    traceIdsRef.current = new Set(traces.map((tr) => tr.id));
    detailsByIdRef.current = detailsById;
    detailRef.current = detail;
  });

  useEffect(() => { AsyncStorage.getItem(COMPACT_KEY).then((v) => setCompact(v === '1')).catch(() => {}); }, []);
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active')); return () => sub.remove(); }, []);

  const botMap = useMemo(() => new Map<string, any>((Array.isArray(bots) ? bots : []).map((b) => [b.id, b])), [bots]);
  const runningCount = useMemo(() => traces.filter((tr) => tr.status === 'running').length, [traces]);
  const errorCount = useMemo(() => traces.filter((tr) => tr.status === 'error').length, [traces]);
  const finishedCount = useMemo(() => traces.filter((tr) => tr.status !== 'running').length, [traces]);

  useEffect(() => { onRunningCountChange?.(runningCount); }, [runningCount, onRunningCountChange]);

  // Deep link externo (params da rota)
  const routeSyncKey = `${initialTraceId}|${isChatMode ? 1 : 0}|${effectiveScope}|${chatId}`;
  const [prevRouteSyncKey, setPrevRouteSyncKey] = useState(routeSyncKey);
  if (routeSyncKey !== prevRouteSyncKey) {
    setPrevRouteSyncKey(routeSyncKey);
    if (initialTraceId && initialTraceId !== selectedId) {
      setSelectedId(initialTraceId);
      setSelectedSpanId(null);
    } else {
      setSelectedSpanId(null);
    }
    setExpandedGroups(new Set());
  }

  const groupResetKey = `${selectedId}|${effectiveScope}|${chatId}`;
  const [prevGroupResetKey, setPrevGroupResetKey] = useState(groupResetKey);
  if (groupResetKey !== prevGroupResetKey) {
    setPrevGroupResetKey(groupResetKey);
    if (expandedGroups.size > 0) setExpandedGroups(new Set());
  }

  const [prevViewMode, setPrevViewMode] = useState(viewMode);
  if (viewMode !== prevViewMode) {
    setPrevViewMode(viewMode);
    if (viewMode !== 'graph' && selectedSpanId?.startsWith(TOOL_GROUP_PREFIX)) {
      setSelectedSpanId(null);
    }
  }

  const toggleCompact = useCallback(() => {
    setCompact((prev) => { const next = !prev; AsyncStorage.setItem(COMPACT_KEY, next ? '1' : '0').catch(() => {}); return next; });
    setExpandedGroups(new Set());
    setSelectedSpanId((cur) => (cur && cur.startsWith(TOOL_GROUP_PREFIX) ? null : cur));
  }, []);
  const expandGroup = useCallback((groupId: string) => {
    setExpandedGroups((prev) => new Set(prev).add(groupId));
    setSelectedSpanId(null);
  }, []);
  const expandedKey = useMemo(() => [...expandedGroups].sort().join(','), [expandedGroups]);

  // Título da conversa quando não há traces / chatTitle
  useEffect(() => {
    if (!chatId) return undefined;
    let cancelled = false;
    tracesApi.chats().then((list) => {
      if (cancelled) return;
      const found = (Array.isArray(list) ? list : []).find((c) => c.id === chatId);
      if (found?.title) setChatTitleHint(found.title);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [chatId]);

  const updateRoute = useCallback((next: Omit<TraceRoute, 'tab'>) => onRouteChange(next), [onRouteChange]);

  // Foco automático no trace de um bot (vindo de "Hoje")
  useEffect(() => {
    if (isChatMode || !focusBotId || focusAppliedRef.current === focusBotId || !traces.length) return;
    const match = traces.find((tr) => tr.status === 'running' && (tr.bot === focusBotId || tr.bots?.includes(focusBotId)))
      || traces.find((tr) => tr.bot === focusBotId || tr.bots?.includes(focusBotId));
    if (match) {
      focusAppliedRef.current = focusBotId;
      const raf = requestAnimationFrame(() => {
        setSelectedId(match.id);
        setSelectedSpanId(null);
        updateRoute({ chatId: '', scope: 'run', traceId: match.id });
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [isChatMode, focusBotId, traces, updateRoute]);

  const fetchList = useCallback(async (quiet = false, targetChatId = chatIdRef.current) => {
    if (!quiet) setLoading(true);
    try {
      const res = await tracesApi.list(targetChatId ? { chatId: targetChatId, limit: 100 } : { limit: 100 });
      if (chatIdRef.current !== targetChatId) return;
      const list = Array.isArray(res?.traces) ? res.traces : Array.isArray(res) ? res : [];
      setTraces((cur) => (quiet ? mergeTraceList(cur, list) : mergeTraceList([], list)));
      setLoadError('');
    } catch (e: any) {
      if (chatIdRef.current !== targetChatId) return;
      setLoadError(e?.message || 'Falha ao carregar traces');
    } finally {
      if (chatIdRef.current === targetChatId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      setTraces([]);
      setDetail(null);
      setDetailsById({});
      setSelectedSpanId(null);
      setSelectedId(initialTraceId || '');
      setFilter('all');
      setQuery('');
      if (!chatId) setChatTitleHint('');
      void fetchList(false, chatId);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // SSE com reconexão; estado preservado ao cair.
  useEffect(() => {
    const matchesScopeChat = (tr: any) => !chatIdRef.current || tr?.chatId === chatIdRef.current;
    const patchDetails = (id: string, ev: any) => setDetailsById((prev) => (prev[id] ? { ...prev, [id]: applySpanEventToDetail(prev[id], ev) } : prev));
    const h = openTraceEvents((ev) => {
      if (ev.type === 'hello') {
        setSseState('live'); setLoading(false); setLoadError('');
        if (Array.isArray(ev.traces)) {
          const incoming = chatIdRef.current ? ev.traces.filter((tr: any) => tr.chatId === chatIdRef.current) : ev.traces;
          if (incoming.length || !chatIdRef.current) setTraces((cur) => mergeTraceList(cur, incoming));
        }
        return;
      }
      if (ev.type === 'trace_start' && ev.trace) {
        if (!matchesScopeChat(ev.trace)) return;
        setTraces((cur) => upsertTraceSummary(cur, ev.trace));
        return;
      }
      if (ev.type === 'trace_end' && ev.trace) {
        if (!matchesScopeChat(ev.trace)) return;
        setTraces((cur) => upsertTraceSummary(cur, ev.trace));
        if (ev.trace.id === selectedIdRef.current) setDetail((d: any) => applySpanEventToDetail(d, ev));
        patchDetails(ev.trace.id, ev);
        return;
      }
      if (ev.type === 'span_start' && ev.traceId && ev.span) {
        if (chatIdRef.current && !traceIdsRef.current.has(ev.traceId)) return;
        setTraces((cur) => cur.map((tr) => {
          if (tr.id !== ev.traceId) return tr;
          const nextBots = ev.span.bot && !(tr.bots || []).includes(ev.span.bot) ? [...(tr.bots || []), ev.span.bot] : tr.bots;
          return {
            ...tr,
            spanCount: (tr.spanCount || 0) + 1,
            toolCount: ev.span.kind === 'tool' ? (tr.toolCount || 0) + 1 : (tr.toolCount || 0),
            delegationCount: ev.span.kind === 'delegation' ? (tr.delegationCount || 0) + 1 : (tr.delegationCount || 0),
            bots: nextBots,
          };
        }));
        if (ev.traceId === selectedIdRef.current) setDetail((d: any) => applySpanEventToDetail(d, ev));
        patchDetails(ev.traceId, ev);
        return;
      }
      if (ev.type === 'span_update' && ev.traceId) {
        if (chatIdRef.current && !traceIdsRef.current.has(ev.traceId)) return;
        if (ev.traceId === selectedIdRef.current) setDetail((d: any) => applySpanEventToDetail(d, ev));
        patchDetails(ev.traceId, ev);
        return;
      }
      if (ev.type === 'span_end' && ev.traceId) {
        if (chatIdRef.current && !traceIdsRef.current.has(ev.traceId)) return;
        if (ev.tracePatch) setTraces((cur) => patchTraceSummary(cur, ev.traceId, ev.tracePatch));
        if (ev.traceId === selectedIdRef.current) setDetail((d: any) => applySpanEventToDetail(d, ev));
        patchDetails(ev.traceId, ev);
        return;
      }
      if (ev.type === 'traces_clear') {
        setTraces((cur) => cur.filter((tr) => tr.status === 'running'));
        setDetailsById((prev) => {
          const next: Record<string, any> = {};
          for (const [k, v] of Object.entries(prev)) if (v?.status === 'running') next[k] = v;
          return next;
        });
        const curDetail = detailRef.current;
        if (curDetail && curDetail.status !== 'running') {
          setDetail(null);
          setSelectedId('');
          setSelectedSpanId(null);
        }
      }
    }, (st) => {
      setSseState(st);
      if (st === 'live') setLoadError('');
    });
    return () => h.close();
  }, []);

  const fetchDetail = useCallback(async (id: string) => {
    if (!id) { setDetail(null); setDetailError(''); return; }
    const cached = detailsByIdRef.current[id];
    if (cached && cached.status !== 'running') { setDetail(cached); setDetailError(''); setDetailLoading(false); return; }
    setDetailLoading(true); setDetailError('');
    try {
      const data = await tracesApi.get(id);
      if (selectedIdRef.current === id) { setDetail(data); setDetailError(''); }
      setDetailsById((prev) => ({ ...prev, [id]: data }));
    } catch (e: any) {
      if (selectedIdRef.current === id) setDetailError(e?.message || 'Falha ao carregar detalhe do trace');
    } finally {
      if (selectedIdRef.current === id) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (effectiveScope !== 'run') return undefined;
    const raf = requestAnimationFrame(() => {
      void fetchDetail(selectedId);
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedId, effectiveScope, fetchDetail]);

  // Escopo conversa: carrega detalhes de até 30 processamentos em lotes de 6.
  const convTraceKey = useMemo(
    () => (isChatMode && effectiveScope === 'chat' ? traces.slice(0, 30).map((tr) => `${tr.id}:${tr.status}`).join('|') : ''),
    [isChatMode, effectiveScope, traces],
  );
  useEffect(() => {
    if (!isChatMode || effectiveScope !== 'chat' || !traces.length) return undefined;
    const targets = traces.slice(0, 30).filter((tr) => {
      const ex = detailsByIdRef.current[tr.id];
      return !ex || ex.status === 'running' || (tr.status !== 'running' && ex.status !== tr.status);
    });
    if (!targets.length) return undefined;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      setConvDetailsLoading(true);
      (async () => {
        for (let i = 0; i < targets.length; i += 6) {
          if (cancelled) return;
          const batch = targets.slice(i, i + 6);
          const results = await Promise.allSettled(batch.map((tr) => tracesApi.get(tr.id)));
          if (cancelled) return;
          const updates: Record<string, any> = {};
          results.forEach((r, idx) => { if (r.status === 'fulfilled' && r.value?.id) updates[batch[idx].id] = r.value; });
          if (Object.keys(updates).length) setDetailsById((prev) => ({ ...prev, ...updates }));
        }
        if (!cancelled) setConvDetailsLoading(false);
      })();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      setConvDetailsLoading(false);
    };
  }, [isChatMode, effectiveScope, convTraceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seleciona o primeiro automaticamente (tablet/largo ou modo conversa)
  useEffect(() => {
    if (effectiveScope !== 'run') return undefined;
    if ((!mobile || isChatMode) && !selectedId && traces.length > 0) {
      const firstId = traces[0].id;
      const raf = requestAnimationFrame(() => setSelectedId(firstId));
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [mobile, isChatMode, effectiveScope, selectedId, traces]);

  // Relógio de 1 s só com algo rodando e app ativo
  const anyLive = runningCount > 0 || Boolean(detail?.spans?.some((x: any) => x.status === 'running'));
  useEffect(() => {
    if (!anyLive || !appActive) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [anyLive, appActive]);

  const openWebChat = (cid: string) => {
    if (!cid || !String(cid).startsWith('web:')) return;
    navigateScreen('chat', { chat: String(cid).slice(4) });
  };
  const goChat = () => (isChatMode ? openWebChat(chatId) : navigateScreen('chat'));

  const selectTrace = (id: string) => {
    haptic.selection();
    setSelectedId(id); setSelectedSpanId(null);
    updateRoute({ chatId, scope: 'run', traceId: id });
  };
  const switchScope = (next: 'run' | 'chat') => {
    if (!isChatMode || next === effectiveScope) return;
    setSelectedSpanId(null);
    const nextTraceId = next === 'run' ? (selectedId || traces[0]?.id || '') : selectedId;
    if (next === 'run' && nextTraceId && nextTraceId !== selectedId) setSelectedId(nextTraceId);
    updateRoute({ chatId, scope: next, traceId: next === 'run' ? nextTraceId : '' });
  };
  const focusRunFromAggregate = (traceId: string) => {
    setSelectedId(traceId); setSelectedSpanId(null);
    updateRoute({ chatId, scope: 'run', traceId });
  };

  const clearFinished = async () => {
    if (!(await confirmAsk('Limpar traces', 'Limpar todos os traces finalizados? Execuções ao vivo serão mantidas.', 'Limpar traces'))) return;
    setClearing(true);
    try {
      await tracesApi.clear();
      setTraces((cur) => cur.filter((tr) => tr.status === 'running'));
      setDetailsById({});
      if (detail && detail.status !== 'running') {
        setSelectedId(''); setDetail(null); setSelectedSpanId(null);
        updateRoute({ chatId, scope: effectiveScope, traceId: '' });
      }
      toast('Traces finalizados limpos');
    } catch (e: any) {
      toast(e?.message || 'Erro ao limpar traces', 'err');
    } finally { setClearing(false); }
  };

  const filteredTraces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return traces.filter((tr) => {
      if (filter === 'running' && tr.status !== 'running') return false;
      if (filter === 'error' && tr.status !== 'error') return false;
      if (!q) return true;
      const hay = [tr.id, tr.bot, tr.botName, tr.prompt, tr.chatTitle, tr.provider, tr.model, tr.error, tr.source, ...(tr.bots || []), ...(tr.files || [])].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [traces, filter, query]);

  const chatTitleResolved = useMemo(
    () => traces.find((tr) => tr.chatTitle)?.chatTitle || chatTitleHint || (chatId ? chatId.replace(/^web:/, '') : ''),
    [traces, chatTitleHint, chatId],
  );
  const orderedRuns = useMemo(() => [...traces].sort((a, b) => (Number(a.startedAt) || 0) - (Number(b.startedAt) || 0)), [traces]);
  const runNumberById = useMemo(() => { const m = new Map<string, number>(); orderedRuns.forEach((tr, i) => m.set(tr.id, i + 1)); return m; }, [orderedRuns]);

  const aggregate = useMemo(
    () => (isChatMode && effectiveScope === 'chat' ? buildConversationAggregate(traces, detailsById, now, chatTitleResolved) : null),
    [isChatMode, effectiveScope, traces, detailsById, now, chatTitleResolved],
  );
  const activeSummary = useMemo(() => traces.find((tr) => tr.id === selectedId) || null, [traces, selectedId]);
  const activeTrace = detail && detail.id === selectedId ? detail : activeSummary;
  const activeSpans: any[] = useMemo(() => (Array.isArray(activeTrace?.spans) ? activeTrace.spans : []), [activeTrace]);
  const activeEdges: any[] = useMemo(() => (Array.isArray(activeTrace?.edges) ? activeTrace.edges : []), [activeTrace]);
  const temporalSpans = useMemo(() => [...activeSpans].sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0)), [activeSpans]);

  const convGraph = useMemo(() => {
    if (!aggregate) return { spans: [] as any[], edges: [] as any[] };
    if (!compact) return { spans: aggregate.graphSpans, edges: aggregate.graphEdges };
    return compactGraphSpans(aggregate.graphSpans, aggregate.graphEdges, expandedGroups);
  }, [aggregate, compact, expandedGroups]);
  const runGraph = useMemo(() => {
    if (!compact) return { spans: activeSpans, edges: activeEdges };
    return compactGraphSpans(activeSpans, activeEdges, expandedGroups);
  }, [activeSpans, activeEdges, compact, expandedGroups]);

  const selectedGroup = useMemo(() => {
    if (!selectedSpanId || !selectedSpanId.startsWith(TOOL_GROUP_PREFIX)) return null;
    const pool: any[] = effectiveScope === 'chat' ? convGraph.spans : runGraph.spans;
    return pool.find((x) => x.id === selectedSpanId && x.isToolGroup) || null;
  }, [selectedSpanId, effectiveScope, convGraph.spans, runGraph.spans]);

  const selectedOrigin = useMemo(() => {
    if (!selectedSpanId) return null;
    if (effectiveScope === 'chat' && aggregate) {
      if (selectedSpanId === '__conv_root__') return null;
      const origin = aggregate.spanOriginMap.get(selectedSpanId);
      if (!origin) return null;
      const runSpans: any[] = Array.isArray(origin.detail?.spans) ? origin.detail.spans : [origin.span];
      const prefix = `${origin.trace.id}::`;
      const runTemporal = [...runSpans]
        .sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))
        .map((x) => {
          const rawId = String(x.id || '');
          return { ...x, id: rawId.startsWith(prefix) ? rawId : prefix + rawId };
        });
      return { span: { ...origin.span, id: selectedSpanId }, detail: origin.detail || origin.trace, temporalSpans: runTemporal, traceId: origin.trace.id };
    }
    const found = activeSpans.find((x) => x.id === selectedSpanId);
    if (!found) return null;
    return { span: found, detail: activeTrace, temporalSpans, traceId: activeTrace?.id || '' };
  }, [selectedSpanId, effectiveScope, aggregate, activeSpans, activeTrace, temporalSpans]);

  const sseLabel = sseState === 'live' ? 'Ao vivo' : sseState === 'reconnecting' ? 'Reconectando…' : sseState === 'offline' ? 'Offline' : 'Conectando…';
  const sseColor = sseState === 'live' ? t.ok : sseState === 'offline' ? t.danger : t.warn;

  const handleManualRefresh = async () => {
    setRefreshing(true);
    const p = fetchList(false, chatId);
    if (effectiveScope === 'run' && selectedId) {
      setDetailsById((prev) => { const n = { ...prev }; delete n[selectedId]; return n; });
      detailsByIdRef.current = { ...detailsByIdRef.current, [selectedId]: undefined };
      fetchDetail(selectedId);
    } else if (effectiveScope === 'chat') {
      setDetailsById({});
    }
    await p;
    setRefreshing(false);
  };
  const refreshCtl = <RefreshControl refreshing={refreshing} onRefresh={handleManualRefresh} tintColor={t.accent} colors={[t.accent]} />;

  const showList = effectiveScope === 'run' && (wide || (!selectedId && !isChatMode));
  const showCanvas = effectiveScope === 'chat' || wide || Boolean(selectedId) || isChatMode;
  const pickerIdx = orderedRuns.findIndex((tr) => tr.id === selectedId);

  // ---------- partes ----------
  const topbar = (
    <View style={s.topbar}>
      <GlassSurface style={[s.sse, { borderColor: sseColor + '55' }]}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: sseColor }} />
        <Text style={{ color: sseColor, fontSize: 12, fontWeight: '700' }}>{sseLabel}</Text>
      </GlassSurface>
      <IconBtn icon="refresh" size={17} label="Atualizar traces" onPress={handleManualRefresh} />
      {!isChatMode ? <IconBtn icon="trash-outline" size={17} label="Limpar traces finalizados" disabled={clearing || finishedCount === 0} onPress={clearFinished} /> : null}
      <View style={{ flex: 1 }} />
      {showCanvas ? (
        <SegmentedControl
          options={VIEW_OPTIONS}
          value={viewMode}
          onChange={setViewMode}
          style={{ width: 176 }}
        />
      ) : null}
    </View>
  );

  const chatBar = isChatMode ? (
    <Card style={s.chatBar}>
      <View style={[s.row, { gap: 8 }]}>
        <SmallBtn icon="chevron-back" sf="chevron.left" label="Voltar ao chat" onPress={() => openWebChat(chatId)} disabled={!chatId.startsWith('web:')} />
        <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={14} color={t.muted} />
        <Text style={[s.title, { color: t.text, flex: 1 }]} numberOfLines={1}>{chatTitleResolved}</Text>
        <Badge kind="muted">{traces.length} {traces.length === 1 ? 'proc.' : 'procs.'}</Badge>
      </View>
      <View style={[s.row, { gap: 8 }]}>
        <SegmentedControl
          options={SCOPE_OPTIONS}
          value={effectiveScope}
          onChange={switchScope}
          style={{ flex: 1 }}
        />
        <SmallBtn label="Todos" onPress={() => updateRoute({ chatId: '', scope: 'run', traceId: '' })} />
      </View>
    </Card>
  ) : null;

  const banners = (
    <>
      {sseState === 'reconnecting' ? (
        <View style={[s.warnBanner, { backgroundColor: t.warn + '1a', borderColor: t.warn + '55' }]}>
          <Text style={{ color: t.warn, flex: 1, fontSize: 13, fontWeight: '500' }}>Conexão ao vivo interrompida — reconectando…</Text>
          <Pressable onPress={handleManualRefresh} hitSlop={8}><Text style={{ color: t.accent, fontWeight: '700' }}>Atualizar agora</Text></Pressable>
        </View>
      ) : null}
      {loadError || sseState === 'offline' ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
          <ErrorLine error={loadError || 'Conexão ao vivo perdida. Os traces carregados continuam visíveis.'} onRetry={handleManualRefresh} />
        </View>
      ) : null}
    </>
  );

  const listPane = (
    <View style={[{ flex: 1 }, wide && { maxWidth: 360, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: t.border }]}>
      <View style={{ padding: 12, gap: 8 }}>
        <View style={[s.search, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="magnifyingglass" fallback="search" size={15} color={t.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Bot, prompt, tool, erro…"
            placeholderTextColor={t.muted}
            selectionColor={t.accent}
            style={[s.searchInput, { color: t.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Filtrar traces"
          />
          {query ? (
            <Pressable hitSlop={8} onPress={() => setQuery('')} accessibilityLabel="Limpar busca">
              <NativeIcon sf="xmark.circle.fill" fallback="close-circle" size={16} color={t.muted} />
            </Pressable>
          ) : null}
        </View>
        <View style={[s.row, { gap: 6 }]}>
          <Chip label="Todos" on={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`Ao vivo${runningCount > 0 ? ` (${runningCount})` : ''}`} on={filter === 'running'} onPress={() => setFilter('running')} />
          <Chip label={`Erros${errorCount > 0 ? ` (${errorCount})` : ''}`} on={filter === 'error'} onPress={() => setFilter('error')} />
        </View>
      </View>
      {loading && !traces.length ? (
        <View style={{ paddingHorizontal: 12 }}><Skeleton rows={5} height={70} /></View>
      ) : (
        <FlatList
          data={filteredTraces}
          keyExtractor={(tr) => tr.id}
          refreshControl={refreshCtl}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 40, gap: 8 }}
          ListEmptyComponent={!traces.length ? (
            <Empty icon="git-network-outline" tone="muted" title={isChatMode ? 'Nenhum processamento nesta conversa' : 'Nenhum fluxo registrado ainda'}
              text="Execuções de bots, delegações e tools aparecem aqui ao vivo.">
              <SmallBtn label={isChatMode ? 'Voltar ao chat' : 'Ir para o Chat'} onPress={goChat} />
            </Empty>
          ) : (
            <Empty icon="search" tone="muted" title="Nenhum trace encontrado" text="Nenhum trace encontrado para esse filtro.">
              <SmallBtn label="Limpar filtros" onPress={() => { setFilter('all'); setQuery(''); }} />
            </Empty>
          )}
          renderItem={({ item: tr }) => {
            const botObj = botMap.get(tr.bot) || { id: tr.bot, name: tr.botName || tr.bot || 'Agente' };
            const sel = tr.id === selectedId;
            const isErr = tr.status === 'error';
            const runIdx = isChatMode ? runNumberById.get(tr.id) : null;
            const metaParts = [`${tr.spanCount || 1} spans`, `${tr.toolCount || 0} tools`, formatDur(traceDuration(tr, null, now))];
            const costStr = formatCost(tr.cost);
            if (costStr) metaParts.push(costStr);
            return (
              <Pressable
                onPress={() => selectTrace(tr.id)}
                accessibilityState={{ selected: sel }}
                style={({ pressed }) => ({ opacity: pressed ? 0.74 : 1 })}
              >
                <Card
                  style={[
                    s.item,
                    sel && { borderColor: t.accent, borderWidth: 1.5 },
                    isErr && { backgroundColor: t.danger + '12' },
                  ]}
                >
                  <View style={[s.row, { gap: 7 }]}>
                    <StatusDot status={tr.status || 'done'} />
                    {runIdx ? <Text style={[s.idx, { color: t.muted }]}>#{runIdx}</Text> : null}
                    <BotAvatar bot={botObj} size={20} />
                    <Text style={[s.title, { color: t.text, flex: 1, fontSize: 14 }]} numberOfLines={1}>{tr.botName || botObj.name}</Text>
                    <Text style={[s.meta, { color: t.muted }]}>{formatRelTime(tr.startedAt, now)}</Text>
                  </View>
                  <Text style={{ color: t.text, fontSize: 13.5, lineHeight: 19 }} numberOfLines={2}>{traceTitle(tr)}</Text>
                  <View style={[s.row, { gap: 6 }]}>
                    <Text style={[s.meta, { color: t.muted, fontFamily: mono, flex: 1 }]} numberOfLines={1}>{metaParts.join(' · ')}</Text>
                    {isErr ? <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={13} color={t.danger} /> : null}
                  </View>
                </Card>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );

  const body = (graph: React.ReactNode, waterfall: React.ReactNode) => (viewMode === 'graph' ? <View style={{ flex: 1 }}>{graph}</View> : waterfall);

  let canvas: React.ReactNode = null;
  if (loading && !traces.length) {
    canvas = <View style={{ padding: 12 }}><Skeleton rows={4} height={36} /></View>;
  } else if (effectiveScope === 'chat' && aggregate) {
    if (!aggregate.runCount) {
      canvas = (
        <View style={{ padding: 16 }}>
          <Empty icon="git-network-outline" tone="muted" title="Nenhum processamento registrado nesta conversa"
            text="Envie uma mensagem nesta conversa para acompanhar a linha do tempo, delegações e tools aqui.">
            <SmallBtn icon="chevron-back" sf="chevron.left" label="Voltar ao chat" onPress={() => openWebChat(chatId)} />
          </Empty>
        </View>
      );
    } else {
      const costAll = formatCost(aggregate.totalCost);
      canvas = (
        <View style={{ flex: 1 }}>
          <View style={[s.subhead, { borderBottomColor: t.border }]}>
            <View style={{ flex: 1, gap: 3 }}>
              <View style={[s.row, { gap: 8 }]}>
                <Text style={[s.title, { color: t.text, flexShrink: 1 }]} numberOfLines={1}>{aggregate.title}</Text>
                <Badge kind={statusBadgeKind(aggregate.status)}>{STATUS_LABEL[aggregate.status] || aggregate.status}</Badge>
                {convDetailsLoading ? <NativeIcon sf="arrow.triangle.2.circlepath" fallback="sync" size={13} color={t.muted} /> : null}
              </View>
              <Text style={[s.meta, { color: t.muted }]} numberOfLines={2}>
                {[formatDur(aggregate.totalMs), `${aggregate.runCount} ${aggregate.runCount === 1 ? 'processamento' : 'processamentos'}`,
                  `${aggregate.totalTurns} ${aggregate.totalTurns === 1 ? 'passo' : 'passos'}`, `${aggregate.totalSpans} spans`,
                  aggregate.totalTools > 0 ? `${aggregate.totalTools} tools` : '', costAll].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {aggregate.bots.length ? (
              <View style={{ flexDirection: 'row' }}>
                {(aggregate.bots as string[]).slice(0, 5).map((bid, i) => (
                  <View key={bid} style={{ marginLeft: i ? -6 : 0 }}><BotAvatar bot={botMap.get(bid) || { id: bid, name: bid }} size={22} /></View>
                ))}
              </View>
            ) : null}
          </View>
          {body(
            <TraceGraph detailId={'conv:' + chatId} spans={convGraph.spans} edges={convGraph.edges} botMap={botMap} selectedSpanId={selectedSpanId}
              onSelectSpan={(id) => setSelectedSpanId(id === '__conv_root__' ? null : id)} now={now} compact={compact} onToggleCompact={toggleCompact} expandedKey={expandedKey} />,
            <ConversationWaterfall aggregate={aggregate} botMap={botMap} selectedSpanKey={selectedSpanId} onSelectSpanKey={setSelectedSpanId}
              onFocusRun={focusRunFromAggregate} loadingDetails={convDetailsLoading} now={now} refreshControl={refreshCtl} />,
          )}
        </View>
      );
    }
  } else if (!activeTrace) {
    canvas = (
      <View style={{ padding: 16 }}>
        <Empty icon="git-network-outline" tone="muted"
          title={traces.length ? 'Selecione um processamento na lista' : isChatMode ? 'Nenhum processamento nesta conversa' : 'Nenhum fluxo registrado ainda'}
          text="Execuções de bots, delegações, tasks paralelas, conselhos e chamadas de tools aparecem aqui ao vivo.">
          {!traces.length ? <SmallBtn label={isChatMode ? 'Voltar ao chat' : 'Ir para o Chat'} onPress={goChat} /> : null}
        </Empty>
      </View>
    );
  } else {
    const at = activeTrace;
    const costAt = formatCost(at.cost);
    canvas = (
      <View style={{ flex: 1 }}>
        {mobile && isChatMode && orderedRuns.length > 0 ? (
          <View style={s.picker}>
            <IconBtn icon="chevron-back" sf="chevron.left" label="Processamento anterior" disabled={pickerIdx <= 0} onPress={() => pickerIdx > 0 && selectTrace(orderedRuns[pickerIdx - 1].id)} />
            <Pressable
              onPress={() => {
                haptic.selection();
                setPickerOpen(true);
              }}
              style={[s.pickerBtn, { backgroundColor: t.sunken }]}
              accessibilityLabel="Selecionar processamento"
            >
              <Text style={{ color: t.text, flex: 1, fontSize: 13 }} numberOfLines={1}>
                {pickerIdx >= 0 ? `#${pickerIdx + 1} · ${trunc(traceTitle(orderedRuns[pickerIdx]), 42)} (${formatDur(traceDuration(orderedRuns[pickerIdx], null, now))})` : 'Selecionar processamento'}
              </Text>
              <NativeIcon sf="chevron.down" fallback="chevron-down" size={13} color={t.muted} />
            </Pressable>
            <IconBtn icon="chevron-forward" sf="chevron.right" label="Próximo processamento" disabled={pickerIdx < 0 || pickerIdx >= orderedRuns.length - 1}
              onPress={() => pickerIdx >= 0 && pickerIdx < orderedRuns.length - 1 && selectTrace(orderedRuns[pickerIdx + 1].id)} />
          </View>
        ) : null}
        <View style={[s.subhead, { borderBottomColor: t.border }]}>
          {mobile && !isChatMode ? (
            <Pressable
              hitSlop={8}
              accessibilityLabel="Voltar para lista de traces"
              style={[s.row, { gap: 2 }]}
              onPress={() => {
                haptic.light();
                setSelectedId('');
                setSelectedSpanId(null);
                updateRoute({ chatId: '', scope: 'run', traceId: '' });
              }}
            >
              <NativeIcon sf="chevron.left" fallback="chevron-back" size={18} color={t.accent} weight="semibold" />
              <Text style={{ color: t.accent, fontWeight: '700' }}>Traces</Text>
            </Pressable>
          ) : null}
          <View style={{ flex: 1, gap: 3 }}>
            <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
              {isChatMode && runNumberById.get(at.id) ? <Text style={[s.idx, { color: t.muted }]}>#{runNumberById.get(at.id)}</Text> : null}
              <Text style={[s.title, { color: t.text, flexShrink: 1 }]} numberOfLines={2}>{traceTitle(at)}</Text>
              <Badge kind={statusBadgeKind(at.status)}>{STATUS_LABEL[at.status] || at.status}</Badge>
              {at.source && SOURCE_LABEL[at.source] ? <Badge kind="muted">{SOURCE_LABEL[at.source]}</Badge> : null}
              {at.droppedSpans > 0 ? <Badge kind="warn">+{at.droppedSpans} omitidos</Badge> : null}
            </View>
            <Text style={[s.meta, { color: t.muted }]} numberOfLines={1}>
              {[formatDur(traceDuration(at, activeSpans, now)), costAt, `${activeSpans.length || at.spanCount || 0} spans`, at.toolCount > 0 ? `${at.toolCount} tools` : '', formatClockTime(at.startedAt)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {!isChatMode && at.chatId && String(at.chatId).startsWith('web:') ? (
            <SmallBtn icon="open-outline" sf="arrow.up.right.square" label={mobile ? 'Chat' : 'Abrir chat'} onPress={() => openWebChat(at.chatId)} />
          ) : null}
        </View>
        {detailError ? <View style={{ paddingHorizontal: 12, paddingTop: 8 }}><ErrorLine error={detailError} onRetry={() => fetchDetail(selectedId)} /></View> : null}
        {detailLoading && !activeSpans.length ? (
          <View style={{ padding: 12 }}><Skeleton rows={4} height={32} /></View>
        ) : body(
          <TraceGraph detailId={at.id} spans={runGraph.spans} edges={runGraph.edges} botMap={botMap} selectedSpanId={selectedSpanId}
            onSelectSpan={setSelectedSpanId} now={now} compact={compact} onToggleCompact={toggleCompact} expandedKey={expandedKey} />,
          <TraceWaterfall detail={at} spans={activeSpans} botMap={botMap} selectedSpanId={selectedSpanId} onSelectSpan={setSelectedSpanId} now={now} refreshControl={refreshCtl} />,
        )}
      </View>
    );
  }

  const sheetTitle = selectedGroup ? `${selectedGroup.toolCount} tools agrupadas` : selectedOrigin ? spanDisplayName(selectedOrigin.span, botMap) : '';

  return (
    <View style={{ flex: 1 }}>
      {topbar}
      {chatBar}
      {banners}
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {showList ? listPane : null}
        {showCanvas && (wide || !showList) ? <View style={{ flex: 1 }}>{canvas}</View> : null}
      </View>

      <Sheet visible={Boolean(selectedGroup || selectedOrigin)} title={sheetTitle} onClose={() => setSelectedSpanId(null)} full>
        {selectedGroup ? (
          <ToolGroupDetailContent group={selectedGroup} onExpandGroup={expandGroup} onSelectSpan={setSelectedSpanId} now={now} />
        ) : selectedOrigin ? (
          <SpanDetailContent span={selectedOrigin.span} detail={selectedOrigin.detail} temporalSpans={selectedOrigin.temporalSpans} botMap={botMap}
            onSelectSpan={setSelectedSpanId} now={now}
            onFocusRun={effectiveScope === 'chat' && selectedOrigin.traceId ? () => focusRunFromAggregate(selectedOrigin.traceId) : undefined} />
        ) : null}
      </Sheet>

      <Sheet visible={pickerOpen} title="Processamentos" onClose={() => setPickerOpen(false)}>
        {orderedRuns.map((tr, i) => (
          <MenuRow key={tr.id} label={`#${i + 1} · ${trunc(traceTitle(tr), 60)}`} sub={`${formatClockTime(tr.startedAt)} · ${formatDur(traceDuration(tr, null, now))} · ${STATUS_LABEL[tr.status] || tr.status}`}
            on={tr.id === selectedId} onPress={() => { setPickerOpen(false); selectTrace(tr.id); }} />
        ))}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  sse: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginRight: 2 },
  chatBar: { marginHorizontal: 12, marginBottom: 6, padding: 12, gap: 10 },
  warnBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 6, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 15, fontWeight: '700', letterSpacing: -0.15 },
  meta: { fontSize: 12 },
  idx: { fontFamily: mono, fontSize: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15 },
  item: { padding: 13, gap: 6 },
  subhead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingTop: 4 },
  pickerBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
});
