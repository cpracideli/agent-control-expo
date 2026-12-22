// Editor visual de workflows: lista de blocos (reordenar, inserir, remover), inspetor e destaque da execução ao vivo.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { botsApi, schedApi } from '@/lib/bots/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, IconBtn, Label, Sheet, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useToast } from '@/components/ops/kit';
import { KINDS, StepFields, blankStep, nextStepNum } from '@/components/schedules/workflow';

export default function WorkflowsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

type Draft = { id?: string; name: string; cron: string; steps: any[] };

function Inner() {
  const toast = useToast();
  const wfs = useLoad(() => schedApi.workflows(), [], 30000);
  const bots = useLoad(() => botsApi.bots(), []);
  const runsQ = useLoad(() => schedApi.workflowRuns(), [], 2000);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cur, setCur] = useState(0);
  const [inspector, setInspector] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, act] = useAction(toast);

  const list: any[] = Array.isArray(wfs.data) ? wfs.data : [];
  useEffect(() => { if (!sel && !dirty && list.length) setSel(list[0].id); }, [list, sel, dirty]);
  const wf = list.find((w) => w.id === sel);
  useEffect(() => {
    if (wf && !dirty) { setDraft({ id: wf.id, name: wf.name, cron: wf.trigger?.cron || '', steps: JSON.parse(JSON.stringify(wf.steps || [])) }); setCur(0); }
  }, [wf, dirty]);

  const runs: any[] = Array.isArray(runsQ.data) ? runsQ.data : [];
  const run = useMemo(() => (draft?.id ? runs.filter((r) => r.workflowId === draft.id).sort((a, b) => String(b.started).localeCompare(String(a.started)))[0] : null), [runs, draft?.id]);
  const stat = (i: number) => {
    if (!run || dirty) return '';
    const log = run.stepLogs?.[i];
    if (log) return log.status === 'ok' ? 'ok' : log.status === 'error' ? 'err' : log.status === 'running' ? 'live' : 'wait';
    return '';
  };
  const setSteps = (steps: any[]) => { setDraft((d) => (d ? { ...d, steps } : d)); setDirty(true); };
  const patchStep = (i: number, p: any) => draft && setSteps(draft.steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (a: number, b: number) => {
    if (!draft || b < 0 || b >= draft.steps.length || a === b) return;
    haptic('select');
    const s = [...draft.steps]; const [x] = s.splice(a, 1); s.splice(b, 0, x); setSteps(s); setCur(b);
  };
  const add = (type: string, at?: number) => {
    if (!draft) return;
    const s = [...draft.steps]; const n = blankStep(type, nextStepNum(s)); const idx = at ?? s.length; s.splice(idx, 0, n); setSteps(s); setCur(idx); setInspector(true);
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
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={wfs.refreshing} onRefresh={() => { wfs.refresh(); runsQ.reload(); }} tintColor={theme.accent} />}>
        <ErrorLine error={wfs.error} onRetry={() => wfs.reload()} />
        <View style={kitStyles.row}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Editor de workflows</Text>
          <SmallBtn variant="primary" icon="add" label="Novo" onPress={startNew} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {list.map((w) => <Chip key={w.id} label={w.name} on={w.id === sel && !(dirty && !draft?.id)} onPress={() => choose(w.id)} />)}
          {!list.length && !draft ? <Text style={kitStyles.muted}>Nenhum workflow ainda. Toque em Novo para montar o primeiro.</Text> : null}
        </ScrollView>

        {draft ? (
          <>
            <TextInput accessibilityLabel="Nome" style={kitStyles.input} value={draft.name} onChangeText={(v) => { setDraft({ ...draft, name: v }); setDirty(true); }} />
            <TextInput accessibilityLabel="Cron" style={[kitStyles.input, { fontFamily: 'monospace' }]} placeholder="cron (opcional)" placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false}
              value={draft.cron} onChangeText={(v) => { setDraft({ ...draft, cron: v }); setDirty(true); }} />

            <View style={s.start}><Text style={s.startText}>Gatilho{draft.cron ? ' · ' + draft.cron : ' · manual'}</Text></View>
            {draft.steps.map((st, i) => {
              const K = KINDS[st.type] || KINDS.bot; const state = stat(i);
              return (
                <View key={st.id + i}>
                  <View style={s.link}><Pressable hitSlop={8} accessibilityLabel="Inserir bloco aqui" onPress={() => add('bot', i)} style={s.ins}><Ionicons name="add" size={14} color={theme.accent} /></Pressable></View>
                  <Pressable onPress={() => { setCur(i); setInspector(true); }} style={[s.node, { borderLeftColor: K.color }, i === cur && { borderColor: K.color }, state === 'live' && { backgroundColor: K.color + '22' }]}>
                    <View style={[s.nodeIc, { backgroundColor: K.color + '2b' }]}><Ionicons name={K.icon} size={17} color={K.color} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '800' }} numberOfLines={1}>{st.name}</Text>
                      <Text style={kitStyles.muted}>{K.label}{st.type === 'bot' ? ' · ' + (st.bot || 'default') : ''}</Text>
                    </View>
                    {state ? <Badge kind={state === 'ok' ? 'ok' : state === 'err' ? 'err' : 'warn'}>{state === 'live' ? 'rodando' : state === 'ok' ? 'ok' : state === 'err' ? 'erro' : 'aguarda'}</Badge> : null}
                    <IconBtn icon="chevron-up" label="Subir" size={18} color={theme.muted} disabled={i === 0} onPress={() => move(i, i - 1)} />
                    <IconBtn icon="chevron-down" label="Descer" size={18} color={theme.muted} disabled={i === draft.steps.length - 1} onPress={() => move(i, i + 1)} />
                  </Pressable>
                </View>
              );
            })}
            <View style={s.link} />
            <View style={s.start}><Text style={s.startText}>Fim</Text></View>

            <Label>Blocos</Label>
            <View style={kitStyles.wrap}>
              {Object.entries(KINDS).map(([k, v]) => <Chip key={k} label={v.label} icon={v.icon} onPress={() => add(k)} />)}
            </View>
          </>
        ) : null}
      </ScrollView>

      <Sheet visible={Boolean(inspector && step)} full title={step ? 'Bloco: ' + step.name : 'Bloco'} onClose={() => setInspector(false)}>
        {step && draft ? (
          <>
            <StepFields step={step} bots={bots.data || []} onPatch={(p) => patchStep(cur, p)} />
            {draft.steps.length > 1 ? (
              <SmallBtn variant="danger" icon="trash-outline" label="Remover bloco" onPress={() => { setSteps(draft.steps.filter((_, j) => j !== cur)); setCur(0); setInspector(false); }} />
            ) : null}
            <SmallBtn variant="primary" label="Pronto" onPress={() => setInspector(false)} />
          </>
        ) : null}
      </Sheet>

      {draft ? (
        <View style={s.bar}>
          <Text style={[kitStyles.muted, { flex: 1 }]} numberOfLines={1}>{dirty ? 'Alterações não salvas' : run ? 'Última execução: ' + run.status : 'Salvo'}</Text>
          {draft.id ? <IconBtn icon="trash-outline" label="Remover workflow" color={theme.danger} onPress={remove} /> : null}
          {draft.id ? <SmallBtn icon="flash-outline" label="Rodar" disabled={dirty || busy === 'run'} onPress={runNow} /> : null}
          <SmallBtn variant="primary" icon="save-outline" label="Salvar" disabled={!dirty} busy={busy === 'save'} onPress={save} />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  start: { alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border },
  startText: { color: theme.muted, fontSize: 12.5, fontWeight: '700' },
  link: { height: 22, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 0 },
  ins: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border },
  node: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderLeftWidth: 4 },
  nodeIc: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, paddingBottom: 18, backgroundColor: theme.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
});
