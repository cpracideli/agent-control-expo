// Action Inbox ("Central de Decisões"): aprovações, nudges, rascunhos assistidos, tarefas em revisão e workflows aguardando.
// Porte Liquid Glass iOS 26. Deep link: /inbox?draft=ID abre o rascunho em edição (ou o recibo).
import { withStagger } from '@/components/motion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';
import { Card, GlassPill } from '@/components/ui';
import { ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, useBridgeEvents, useLoad } from '@/lib/ops/util';
import {
  Empty,
  ErrorLine,
  SmallBtn,
  ToastHost,
  iconToSf,
  kitStyles,
  useOpsStyles,
  type IconName,
} from '@/components/ops/kit';
import { DraftCard, DraftReceipt, PromptApproval, ReviewTicketRow } from '@/components/ops/inbox';
import NewDraftSheet from '@/components/ops/NewDraftSheet';

type Row = {
  key: string;
  type: 'head' | 'prompt' | 'draft' | 'review' | 'flow';
  title?: string;
  icon?: IconName;
  item?: any;
};

export default function InboxScreen() {
  return (
    <ToastHost>
      <InboxInner />
    </ToastHost>
  );
}

const EMPTY_INBOX = {
  total: 0,
  prompts: [] as any[],
  nudges: [] as any[],
  drafts: [] as any[],
  reviewTickets: [] as any[],
  waitingWorkflows: [] as any[],
};

function InboxInner() {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const router = useRouter();
  const navigateScreen = useNavigateScreen();
  const params = useLocalSearchParams<{ draft?: string }>();
  const focusId = params.draft ? String(params.draft) : '';
  const inbox = useLoad(() => ops.inbox(), [], 10000);
  const [newOpen, setNewOpen] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);
  const [rLoading, setRLoading] = useState(false);
  const [rError, setRError] = useState('');
  const [highlight, setHighlight] = useState('');
  const listRef = useRef<FlatList<Row>>(null);
  const autoFocused = useRef('');
  const fetched = useRef('');

  const data = useMemo(
    () => (inbox.data && !Array.isArray(inbox.data) ? inbox.data : EMPTY_INBOX),
    [inbox.data],
  );
  const drafts: any[] = useMemo(
    () => (Array.isArray(data.drafts) ? data.drafts : []),
    [data.drafts],
  );
  const refresh = () => inbox.reload();
  useBridgeEvents(['draft', 'prompt'], () => inbox.reload());

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const prompts = Array.isArray(data.prompts) ? data.prompts : [];
    const nudges = (Array.isArray(data.nudges) ? data.nudges : []).map((n: any) => ({ ...n, kind: 'nudge' }));
    const pn = [...prompts, ...nudges];
    if (pn.length) {
      out.push({ key: 'h-p', type: 'head', title: 'Aprovações & Nudges', icon: 'notifications-outline' });
      pn.forEach((p) => out.push({ key: 'p' + p.id, type: 'prompt', item: p }));
    }
    if (drafts.length) {
      out.push({
        key: 'h-d',
        type: 'head',
        title: `Rascunhos assistidos (${drafts.length})`,
        icon: 'mail-outline',
      });
      drafts.forEach((d) => out.push({ key: 'd' + d.id, type: 'draft', item: d }));
    }
    const rv = data.reviewTickets || [];
    if (rv.length) {
      out.push({
        key: 'h-r',
        type: 'head',
        title: `Tarefas aguardando revisão (${rv.length})`,
        icon: 'checkbox-outline',
      });
      rv.forEach((tk: any) => out.push({ key: 'r' + tk.id, type: 'review', item: tk }));
    }
    const wf = data.waitingWorkflows || [];
    if (wf.length) {
      out.push({
        key: 'h-w',
        type: 'head',
        title: 'Workflows aguardando aprovação',
        icon: 'flash-outline',
      });
      wf.forEach((w: any) => out.push({ key: 'w' + w.id, type: 'flow', item: w }));
    }
    return out;
  }, [data, drafts]);

  // Foco por deep link: rascunho na lista → destaca/edita/rola; senão busca o recibo.
  useEffect(() => {
    if (!focusId) {
      autoFocused.current = '';
      fetched.current = '';
      return;
    }
    const match = drafts.find((d) => d.id === focusId);
    if (match) {
      if (autoFocused.current !== focusId) {
        autoFocused.current = focusId;
        const idx = rows.findIndex((r) => r.key === 'd' + focusId);
        const id = setTimeout(() => {
          setHighlight(focusId);
          setReceipt(null);
          setRError('');
          setRLoading(false);
          if (idx >= 0) listRef.current?.scrollToIndex({ index: idx, viewPosition: 0.2, animated: true });
        }, 50);
        return () => clearTimeout(id);
      }
      return;
    }
    if (inbox.loading && !inbox.data) return;
    if (fetched.current === focusId) return;
    fetched.current = focusId;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      setRLoading(true);
      setRError('');
      ops
        .draft(focusId)
        .then((d) => {
          if (!cancelled) {
            setReceipt(d);
            setRError('');
          }
        })
        .catch((e) => {
          if (!cancelled) {
            setReceipt(null);
            setRError(
              e?.status === 404 ? `Rascunho #${focusId} não encontrado.` : e?.message || 'Erro ao carregar rascunho.',
            );
          }
        })
        .finally(() => {
          if (!cancelled) setRLoading(false);
        });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [focusId, drafts, inbox.loading, inbox.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeHighlight = focusId ? highlight : '';
  const activeReceipt = focusId ? receipt : null;
  const activeRLoading = focusId ? rLoading : false;
  const activeRError = focusId ? rError : '';

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <Text style={[opsStyles.muted, { flex: 1 }]}>
          Tudo que aguarda sua aprovação, revisão ou envio em um só lugar.
        </Text>
        <GlassPill
          label="Novo rascunho"
          icon={{ sf: 'plus', fallback: 'add', color: t.accent }}
          onPress={() => setNewOpen(true)}
        />
      </View>
      <ErrorLine error={inbox.error} onRetry={() => inbox.reload()} />
      <DraftReceipt
        draft={activeReceipt}
        loading={activeRLoading}
        error={activeRError}
        onDismiss={() => {
          setReceipt(null);
          setRError('');
          router.setParams({ draft: '' } as any);
        }}
      />
      {data.total === 0 && !inbox.loading && !activeReceipt && !activeRLoading ? (
        <Card>
          <Empty title="Tudo limpo!" text="Nenhuma pendência aguardando sua decisão agora." />
        </Card>
      ) : null}
    </View>
  );

  const renderItem = ({ item: r }: { item: Row }) => {
    if (r.type === 'head') {
      return (
        <View style={[kitStyles.row, { marginTop: 8, paddingHorizontal: 4 }]}>
          {r.icon ? (
            <NativeIcon sf={iconToSf(r.icon)} fallback={r.icon} size={14} color={t.accent} weight="semibold" />
          ) : null}
          <Text style={[s.head, { color: t.muted }]}>{r.title}</Text>
        </View>
      );
    }
    if (r.type === 'prompt') return <PromptApproval p={r.item} refresh={refresh} />;
    if (r.type === 'draft') {
      return (
        <DraftCard
          d={r.item}
          refresh={refresh}
          highlighted={activeHighlight === r.item.id}
          startEditing={activeHighlight === r.item.id}
          onReceipt={setReceipt}
        />
      );
    }
    if (r.type === 'review') return <ReviewTicketRow tk={r.item} refresh={refresh} long />;
    const w = r.item;
    return (
      <Card style={s.flow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{w.workflowName}</Text>
          <Text style={opsStyles.muted}>
            Etapa {(w.currentStep || 0) + 1} · iniciado há {ago(w.started)}
          </Text>
        </View>
        <SmallBtn
          icon="git-branch-outline"
          label="Ver Workflow"
          onPress={() => navigateScreen('workflows')}
        />
      </Card>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        ref={listRef}
        style={{ flex: 1, backgroundColor: t.bg }}
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={header}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={inbox.refreshing}
            onRefresh={inbox.refresh}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
        onScrollToIndexFailed={() => {}}
      />
      <NewDraftSheet visible={newOpen} onClose={() => setNewOpen(false)} onSaved={refresh} />
    </View>
  );
}

const s = StyleSheet.create({
  head: { fontWeight: '600', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4 },
  flow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
