// Peças de workflow compartilhadas: tipos de bloco, campos do bloco, seção "Briefing + Workflows" de Agendamentos.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Card, Input, SegmentedControl } from '@/components/ui';
import { schedApi } from '@/lib/bots/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, Label, Section, Sheet, SmallBtn, confirmAsk, kitStyles, mono, useOpsStyles, useToast, type IconName } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';

export const KINDS: Record<string, { label: string; icon: IconName; sf: SFSymbol; color: string }> = {
  bot: { label: 'Bot', icon: 'sparkles-outline', sf: 'sparkles', color: '#0a84ff' },
  condition: { label: 'Condição', icon: 'git-branch-outline', sf: 'arrow.triangle.branch', color: '#ff9f0a' },
  approval: { label: 'Aprovação', icon: 'hand-left-outline', sf: 'hand.raised', color: '#bf5af2' },
  notify: { label: 'Notificar', icon: 'notifications-outline', sf: 'bell', color: '#30d158' },
  draft: { label: 'Rascunho', icon: 'document-text-outline', sf: 'doc.text', color: '#30b0c7' },
  page_data: { label: 'Mini-App', icon: 'server-outline', sf: 'server.rack', color: '#ff375f' },
};
export const blankStep = (type: string, n: number): any => ({
  id: 's' + n, name: KINDS[type].label + ' ' + n, type,
  ...(type === 'bot' ? { bot: 'default', prompt: '' } : type === 'condition' ? { expr: '' } : type === 'approval' ? { title: 'Confirmar', question: 'Aprovar?' } : type === 'page_data' ? { pageId: '' } : { prompt: '{{last}}' }),
});
export const nextStepNum = (steps: any[]) => { let n = steps.length + 1; while (steps.some((s) => s.id === 's' + n)) n++; return n; };

const CHANNEL_OPTIONS: { value: 'whatsapp' | 'email'; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email', label: 'E-mail' },
];

// Campos de um bloco (inspetor).
export function StepFields({ step, bots, onPatch }: { step: any; bots: any[]; onPatch: (p: any) => void }) {
  const ops = useOpsStyles();
  const inp = (key: string, label: string, opts: any = {}) => (
    <View style={{ gap: 4 }}>
      <Label>{label}</Label>
      <Input
        style={[
          opts.mono && { fontFamily: mono },
          opts.rows && { minHeight: opts.rows * 24, textAlignVertical: 'top' },
        ]}
        multiline={Boolean(opts.rows)}
        autoCapitalize="none"
        autoCorrect={false}
        value={step[key] || ''}
        onChangeText={(v) => onPatch({ [key]: opts.id ? v.replace(/\W/g, '') : v })}
        placeholder={opts.ph}
      />
      {opts.hint ? <Text style={ops.muted}>{opts.hint}</Text> : null}
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      {inp('name', 'Nome')}
      {inp('id', 'ID', { mono: true, id: true })}
      <Label>Tipo</Label>
      <View style={kitStyles.wrap}>
        {Object.entries(KINDS).map(([k, v]) => (
          <Chip key={k} label={v.label} icon={v.icon} sf={v.sf} on={step.type === k} onPress={() => onPatch({ type: k })} />
        ))}
      </View>
      {step.type === 'bot' ? <><Label>Bot</Label><BotPicker bots={bots.length ? bots : [{ id: 'default', name: 'default' }]} value={step.bot || 'default'} onChange={(bot) => onPatch({ bot })} /></> : null}
      {step.type === 'condition' ? inp('expr', 'Expressão', { mono: true, ph: '{{steps.s1}} contains urgente', hint: 'Se falsa, o fluxo termina aqui.' }) : null}
      {step.type === 'approval' ? <>{inp('title', 'Título')}{inp('question', 'Pergunta', { rows: 3 })}</> : null}
      {step.type === 'page_data' ? inp('pageId', 'ID da página', { mono: true, ph: 'briefing-diario' }) : null}
      {step.type === 'draft' ? (
        <>
          <Label>Canal</Label>
          <SegmentedControl
            options={CHANNEL_OPTIONS}
            value={step.channel === 'email' ? 'email' : 'whatsapp'}
            onChange={(channel) => onPatch({ channel })}
          />
          {inp('to', 'Para')}
        </>
      ) : null}
      {['bot', 'notify', 'draft'].includes(step.type) ? inp('prompt', 'Texto / prompt', { rows: 5, hint: 'Use {{trigger}}, {{last}}, {{steps.s1}}' }) : null}
    </View>
  );
}

export function NewWorkflowSheet({ chats, bots, onClose, onCreated }: { chats: any[]; bots: any[]; onClose: () => void; onCreated: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [name, setName] = useState('');
  const [cron, setCron] = useState('');
  const [steps, setSteps] = useState<any[]>([
    { id: 's1', name: 'Analisar', type: 'bot', bot: 'default', prompt: 'Analise: {{trigger}}' },
    { id: 's2', name: 'Aprovar', type: 'approval', title: 'Confirmar ação', question: 'Aprovar resultado?\n{{steps.s1}}' },
    { id: 's3', name: 'Notificar', type: 'notify', prompt: 'Concluído: {{steps.s1}}' },
  ]);
  const patch = (i: number, p: any) => setSteps(steps.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const submit = async () => {
    const r = await run('add', () => schedApi.addWorkflow({ name: name.trim(), chatId: chats[0]?.id || '', trigger: cron.trim() ? { cron: cron.trim() } : {}, steps }), 'Workflow criado');
    if (r) { onCreated(); onClose(); }
  };
  return (
    <Sheet visible full title="Novo Workflow Multi-Etapa" onClose={onClose}>
      <Label>Nome</Label>
      <Input value={name} onChangeText={setName} placeholder="Ex.: Triagem NF → Drive → Lembrete" />
      <Label>Cron (opcional)</Label>
      <Input style={{ fontFamily: mono }} value={cron} onChangeText={setCron} autoCapitalize="none" placeholder="0 8 * * *" />
      <View style={kitStyles.row}>
        <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 13 }}>Etapas (use {'{{trigger}}'} e {'{{steps.s1}}'})</Text>
        <SmallBtn
          icon="add"
          label="Adicionar etapa"
          onPress={() => {
            const n = nextStepNum(steps);
            setSteps([...steps, { id: 's' + n, name: 'Etapa ' + n, type: 'bot', bot: 'default', prompt: '' }]);
          }}
        />
      </View>
      {steps.map((st, i) => (
        <Card key={st.id} style={{ padding: 14, gap: 10 }}>
          <StepFields step={st} bots={bots} onPatch={(p) => patch(i, p)} />
          {steps.length > 1 ? <SmallBtn variant="danger" icon="trash-outline" label="Remover etapa" onPress={() => setSteps(steps.filter((_, j) => j !== i))} /> : null}
        </Card>
      ))}
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar Workflow" busy={busy === 'add'} disabled={!name.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

// "Avançado": Briefing diário + workflows multi-etapa com últimas execuções.
export function WorkflowsAndBriefingSection({ chats, bots }: { chats: any[]; bots: any[] }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const wfs = useLoad(() => schedApi.workflows(), [], 20000);
  const runs = useLoad(() => schedApi.workflowRuns(), [], 15000);
  const [busy, run] = useAction(toast);
  const [withAudio, setWithAudio] = useState(false);
  const [newWf, setNewWf] = useState(false);
  const [openRun, setOpenRun] = useState<string | null>(null);
  const list = Array.isArray(wfs.data) ? wfs.data : [];
  const rl = Array.isArray(runs.data) ? runs.data : [];
  const kind = (st: string) => (st === 'ok' || st === 'done' ? 'ok' : st === 'error' ? 'err' : 'warn');
  return (
    <View style={{ gap: 12 }}>
      <Section icon="sunny-outline" title="Briefing Diário Personalizado">
        <Text style={ops.muted}>Cria automaticamente a Página Viva briefing-diario e a rotina das 07:30 reunindo tarefas, e-mails, saúde do servidor e destaques do Radar.</Text>
        <View style={kitStyles.row}>
          <Switch
            value={withAudio}
            onValueChange={(v) => {
              haptic.selection();
              setWithAudio(v);
            }}
            trackColor={{ false: t.sunken, true: t.accent }}
          />
          <Text style={{ color: t.text, flex: 1, fontSize: 13.5 }}>Enviar também nota de voz (podcast 1 min)</Text>
        </View>
        <SmallBtn variant="primary" icon="sunny-outline" label="Ativar Briefing (07:30)" busy={busy === 'mb'} onPress={() => run('mb', () => schedApi.morningBriefing({ chatId: chats[0]?.id || '', withAudio }), 'Briefing Diário (Página Viva + rotina 07:30) ativado!')} />
      </Section>

      <Section icon="git-branch-outline" title={`Workflows Multi-Etapa (${list.length})`} right={<SmallBtn variant="primary" icon="add" label="Novo" onPress={() => setNewWf(true)} />}>
        <ErrorLine error={wfs.error} onRetry={() => wfs.reload()} />
        {wfs.data && !list.length ? <Text style={ops.muted}>Encadeie bots, condições (if), aprovações humanas e atualizações de Mini-Apps com retomada passo-a-passo.</Text> : null}
        {list.map((w) => (
          <View key={w.id} style={[s.box, { backgroundColor: t.sunken, borderColor: t.border }]}>
            <View style={kitStyles.wrap}>
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{w.name}</Text>
              <Badge>{`${w.steps?.length || 0} etapas`}</Badge>
              {w.trigger?.cron ? <Badge kind="info">{w.trigger.cron}</Badge> : null}
            </View>
            <Text style={ops.muted}>{(w.steps || []).map((x: any) => x.name + ' (' + x.type + ')').join(' → ')}</Text>
            <View style={kitStyles.row}>
              <SmallBtn variant="primary" icon="flash-outline" label="Rodar" busy={busy === 'rw' + w.id} onPress={() => run('rw' + w.id, () => schedApi.runWorkflow(w.id, 'manual'), 'Workflow executado').then(() => runs.reload())} />
              <SmallBtn icon="trash-outline" onPress={async () => { if (await confirmAsk('Remover workflow?', `Remover workflow "${w.name}"?`, 'Remover')) run('dw' + w.id, () => schedApi.deleteWorkflow(w.id), 'Removido').then(() => wfs.reload()); }} />
            </View>
          </View>
        ))}
        {rl.length ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 13.5 }}>Últimas execuções de Workflows</Text>
            {rl.slice(0, 8).map((r) => {
              const isOpen = openRun === r.id;
              return (
                <View key={r.id} style={[s.box, { backgroundColor: t.sunken, borderColor: t.border }]}>
                  <Pressable
                    style={kitStyles.row}
                    onPress={() => {
                      haptic.selection();
                      setOpenRun(isOpen ? null : r.id);
                    }}
                  >
                    <Badge kind={kind(r.status)}>{r.status}</Badge>
                    <Text style={{ color: t.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{r.workflowName}</Text>
                    <Text style={ops.muted}>{ago(r.started)} · {r.stepLogs?.length || 0} passos</Text>
                    <NativeIcon
                      sf={isOpen ? 'chevron.down' : 'chevron.right'}
                      fallback={isOpen ? 'chevron-down' : 'chevron-forward'}
                      size={13}
                      color={t.muted}
                    />
                  </Pressable>
                  {isOpen ? (
                    <View style={{ gap: 6 }}>
                      {(r.stepLogs || []).map((st: any, idx: number) => (
                        <View key={idx} style={kitStyles.wrap}>
                          <Badge kind={kind(st.status)}>{st.status}</Badge>
                          <Text style={{ color: t.text, fontWeight: '700' }}>{st.name}</Text>
                          <Text style={ops.muted}>({st.type})</Text>
                          <Text style={[ops.muted, { flexBasis: '100%' }]} numberOfLines={3}>{st.error || st.output}</Text>
                        </View>
                      ))}
                      {r.status === 'error' || r.status === 'waiting_approval' ? (
                        <SmallBtn icon="refresh" label="Retomar daqui" busy={busy === 'rs' + r.id} onPress={() => run('rs' + r.id, () => schedApi.resumeWorkflowRun(r.id), 'Retomando workflow').then(() => runs.reload())} />
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </Section>
      {newWf ? <NewWorkflowSheet chats={chats} bots={bots} onClose={() => setNewWf(false)} onCreated={() => wfs.reload()} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { gap: 8, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
});
