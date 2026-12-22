// Editor visual de workflows: lista de blocos (reordenar, inserir, remover), inspetor e destaque da execução ao vivo.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Card, GlassPill, Input, SectionHeader } from '@/components/ui';
import { useInTab } from '@/components/TabScreenWrap';
import { botsApi, schedApi } from '@/lib/bots/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, IconBtn, Sheet, SmallBtn, ToastHost, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { KINDS, StepFields, blankStep, nextStepNum } from '@/components/schedules/workflow';

export default function WorkflowsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

type Draft = { id?: string; name: string; cron: string; steps: any[] };

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const insets = useSafeAreaInsets();
  const inTab = useInTab();
  const toast = useToast();
  const wfs = useLoad(() => schedApi.workflows(), [], 30000);
  const bots = useLoad(() => botsApi.bots(), []);
  const [fastPoll, setFastPoll] = useState(false);
  const runsQ = useLoad(() => schedApi.workflowRuns(), [fastPoll], fastPoll ? 2000 : 20000);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cur, setCur] = useState(0);
  const [inspector, setInspector] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, act] = useAction(toast);
  const lastWfIdRef = useRef<string | null>(null);

  const list: any[] = useMemo(() => (Array.isArray(wfs.data) ? wfs.data : []), [wfs.data]);
  const firstId = list[0]?.id || null;
  if (!sel && !dirty && firstId) {
    setSel(firstId);
  }
  const wf = list.find((w) => w.id === sel);
  useEffect(() => {
    if (!wf || dirty) return;
    const isNewWf = lastWfIdRef.current !== wf.id;
    lastWfIdRef.current = wf.id;
    const nextDraft: Draft = {
      id: wf.id,
      name: wf.name,
      cron: wf.trigger?.cron || '',
      steps: JSON.parse(JSON.stringify(wf.steps || [])),
    };
    const raf = requestAnimationFrame(() => {
      setDraft(nextDraft);
      if (isNewWf) setCur(0);
    });
    return () => cancelAnimationFrame(raf);
  }, [wf, dirty]);

  const runs: any[] = useMemo(() => (Array.isArray(runsQ.data) ? runsQ.data : []), [runsQ.data]);
  const hasActiveRun = runs.some((r) => r?.status === 'running' || r?.status === 'waiting_approval');
  if (hasActiveRun !== fastPoll) {
    setFastPoll(hasActiveRun);
  }
  const run = useMemo(() => (draft?.id ? runs.filter((r) => r.workflowId === draft.id).sort((a, b) => String(b.started).localeCompare(String(a.started)))[0] : null), [runs, draft]);
  const stat = (i: number) => {
    if (!run || dirty) return '';
    const log = run.stepLogs?.[i];
    if (log) return log.status === 'ok' ? 'ok' : log.status === 'error' ? 'err' : log.status === 'running' ? 'live' : 'wait';
    return '';
  };
  const setSteps = (steps: any[]) => { setDraft((d) => (d ? { ...d, steps } : d)); setDirty(true); };
  const patchStep = (i: number, p: any) => draft && setSteps(draft.steps.map((st, j) => (j === i ? { ...st, ...p } : st)));
  const move = (a: number, b: number) => {
    if (!draft || b < 0 || b >= draft.steps.length || a === b) return;
    haptic.selection();
    const steps = [...draft.steps]; const [x] = steps.splice(a, 1); steps.splice(b, 0, x); setSteps(steps); setCur(b);
  };
  const add = (type: string, at?: number) => {
    if (!draft) return;
    haptic.light();
    const steps = [...draft.steps]; const n = blankStep(type, nextStepNum(steps)); const idx = at ?? steps.length; steps.splice(idx, 0, n); setSteps(steps); setCur(idx); setInspector(true);
  };
  const choose = async (id: string) => {
    if (dirty && !(await confirmAsk('Descartar alterações?', 'Há alterações não salvas neste workflow.', 'Descartar'))) return;
    setDirty(false); setSel(id);
  };
  const startNew = async () => {
    if (dirty && !(await confirmAsk('Descartar alterações?', 'Há alterações não salvas neste workflow.', 'Descartar'))) return;
    setSel(null); setDirty(true); setDraft({ name: 'Novo workflow', cron: '', steps: [blankStep('bot', 1)] }); setCur(0);
  };
  const save = async () => {
    if (!draft) return;
    const body = { name: draft.name.trim() || 'Workflow', trigger: draft.cron.trim() ? { cron: draft.cron.trim() } : {}, steps: draft.steps };
    const r: any = await act('save', () => (draft.id ? schedApi.patchWorkflow(draft.id, body) : schedApi.addWorkflow({ ...body, chatId: '' })), 'Workflow salvo');
    if (r) { setDirty(false); const id = draft.id || r.id; await wfs.reload(); if (id) setSel(id); }
  };
  const remove = async () => {
    if (!draft?.id || !(await confirmAsk('Remover workflow?', `Remover workflow "${draft.name}"?`, 'Remover'))) return;
    await act('del', () => schedApi.deleteWorkflow(draft.id!), 'Removido');
    setDirty(false); setSel(null); setDraft(null); wfs.reload();
  };
  const runNow = () => draft?.id && act('run', () => schedApi.runWorkflow(draft.id!, 'manual'), 'Execução iniciada').then(() => runsQ.reload());
  const step = draft?.steps?.[cur];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={wfs.refreshing} onRefresh={() => { wfs.refresh(); runsQ.reload(); }} tintColor={t.accent} colors={[t.accent]} />}
      >
        <ErrorLine error={wfs.error} onRetry={() => wfs.reload()} />
        <View style={kitStyles.row}>
          <Text style={[s.heading, { color: t.text }]}>Editor de workflows</Text>
          <GlassPill label="Novo" icon={{ sf: 'plus', fallback: 'add', color: t.accent }} onPress={startNew} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {list.map((w) => <Chip key={w.id} label={w.name} on={w.id === sel && !(dirty && !draft?.id)} onPress={() => choose(w.id)} />)}
          {!list.length && !draft ? <Text style={ops.muted}>Nenhum workflow ainda. Toque em Novo para montar o primeiro.</Text> : null}
        </ScrollView>

        {draft ? (
          <>
            <Card style={{ gap: 10 }}>
              <Input accessibilityLabel="Nome" value={draft.name} onChangeText={(v) => { setDraft({ ...draft, name: v }); setDirty(true); }} placeholder="Nome do workflow" />
              <Input
                accessibilityLabel="Cron"
                style={{ fontFamily: mono }}
                placeholder="cron (opcional)"
                autoCapitalize="none"
                autoCorrect={false}
                value={draft.cron}
                onChangeText={(v) => { setDraft({ ...draft, cron: v }); setDirty(true); }}
              />
            </Card>

            <View style={[s.start, { backgroundColor: t.sunken, borderColor: t.border }]}>
              <NativeIcon sf="bolt.fill" fallback="flash" size={12} color={t.muted} />
              <Text style={[s.startText, { color: t.muted }]}>Gatilho{draft.cron ? ' · ' + draft.cron : ' · manual'}</Text>
            </View>
            {draft.steps.map((st, i) => {
              const K = KINDS[st.type] || KINDS.bot;
              const state = stat(i);
              return (
                <View key={st.id + i}>
                  <View style={s.link}>
                    <View style={[s.wire, { backgroundColor: t.border }]} />
                    <Pressable hitSlop={8} accessibilityLabel="Inserir bloco aqui" onPress={() => add('bot', i)}>
                      <GlassSurface isInteractive style={s.ins}>
                        <NativeIcon sf="plus" fallback="add" size={12} color={t.accent} weight="bold" />
                      </GlassSurface>
                    </Pressable>
                  </View>
                  <Pressable
                    onPress={() => {
                      haptic.selection();
                      setCur(i);
                      setInspector(true);
                    }}
                    style={[
                      s.node,
                      {
                        backgroundColor: state === 'live' ? K.color + '20' : t.card,
                        borderColor: i === cur ? K.color : t.border,
                        borderLeftColor: K.color,
                      },
                    ]}
                  >
                    <View style={[s.nodeIc, { backgroundColor: K.color + '24' }]}>
                      <NativeIcon sf={K.sf} fallback={K.icon} size={17} color={K.color} weight="semibold" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{st.name}</Text>
                      <Text style={ops.muted}>{K.label}{st.type === 'bot' ? ' · ' + (st.bot || 'default') : ''}</Text>
                    </View>
                    {state ? <Badge kind={state === 'ok' ? 'ok' : state === 'err' ? 'err' : 'warn'}>{state === 'live' ? 'rodando' : state === 'ok' ? 'ok' : state === 'err' ? 'erro' : 'aguarda'}</Badge> : null}
                    <IconBtn icon="chevron-up" sf="chevron.up" label="Subir" size={17} color={t.muted} disabled={i === 0} onPress={() => move(i, i - 1)} />
                    <IconBtn icon="chevron-down" sf="chevron.down" label="Descer" size={17} color={t.muted} disabled={i === draft.steps.length - 1} onPress={() => move(i, i + 1)} />
                  </Pressable>
                </View>
              );
            })}
            <View style={s.link}>
              <View style={[s.wire, { backgroundColor: t.border }]} />
            </View>
            <View style={[s.start, { backgroundColor: t.sunken, borderColor: t.border }]}>
              <NativeIcon sf="flag.checkered" fallback="checkmark-circle-outline" size={12} color={t.muted} />
              <Text style={[s.startText, { color: t.muted }]}>Fim</Text>
            </View>

            <SectionHeader title="Adicionar bloco" />
            <View style={kitStyles.wrap}>
              {Object.entries(KINDS).map(([k, v]) => <Chip key={k} label={v.label} icon={v.icon} sf={v.sf} onPress={() => add(k)} />)}
            </View>
          </>
        ) : null}
      </ScrollView>

      <Sheet visible={Boolean(inspector && step)} full title={step ? 'Bloco: ' + step.name : 'Bloco'} onClose={() => setInspector(false)}>
        {step && draft ? (
          <>
            <StepFields step={step} bots={Array.isArray(bots.data) ? bots.data : []} onPatch={(p) => patchStep(cur, p)} />
            {draft.steps.length > 1 ? (
              <SmallBtn variant="danger" icon="trash-outline" label="Remover bloco" onPress={() => { setSteps(draft.steps.filter((_, j) => j !== cur)); setCur(0); setInspector(false); }} />
            ) : null}
            <SmallBtn variant="primary" label="Pronto" onPress={() => setInspector(false)} />
          </>
        ) : null}
      </Sheet>

      {draft ? (
        <View
          pointerEvents="box-none"
          style={[
            s.barWrap,
            {
              bottom:
                inTab && Platform.OS === 'ios'
                  ? Math.max(insets.bottom, 84) + 8
                  : Math.max(insets.bottom, 12),
            },
          ]}
        >
          <GlassSurface style={s.bar}>
            <Text style={[ops.muted, { flex: 1 }]} numberOfLines={1}>{dirty ? 'Alterações não salvas' : run ? 'Última: ' + run.status : 'Salvo'}</Text>
            {draft.id ? <IconBtn icon="trash-outline" label="Remover workflow" color={t.danger} onPress={remove} /> : null}
            {draft.id ? <SmallBtn icon="flash-outline" label="Rodar" disabled={dirty || busy === 'run'} onPress={runNow} /> : null}
            <SmallBtn variant="primary" icon="save-outline" sf="square.and.arrow.down" label="Salvar" disabled={!dirty} busy={busy === 'save'} onPress={save} />
          </GlassSurface>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  heading: { fontSize: 19, fontWeight: '700', flex: 1, letterSpacing: -0.3 },
  start: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  startText: { fontSize: 12.5, fontWeight: '600' },
  link: { height: 28, alignItems: 'center', justifyContent: 'center' },
  wire: { position: 'absolute', top: 0, bottom: 0, width: 1.5 },
  ins: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  node: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 4 },
  nodeIc: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  barWrap: { position: 'absolute', left: 14, right: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 24 },
});
