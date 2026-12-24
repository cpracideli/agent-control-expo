// Agendamentos: rotinas (cron, uma vez, webhook, watch), execuções, pausa/retoma, e seção avançada de workflows/briefing.
import { withStagger } from '@/components/motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic, type IoniconsName } from '@/components/glass';
import { Card, GlassPill, SegmentedControl } from '@/components/ui';
import { hookUrl, schedApi, botsApi } from '@/lib/bots/api';
import { STATUS_KIND, STATUS_LABEL, humanCron, nextCronRun } from '@/lib/bots/cron';
import { dateTime, useAction, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, MenuRow, Sheet, SmallBtn, ToastHost, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import ScheduleForm from '@/components/schedules/ScheduleForm';
import RunsSheet from '@/components/schedules/RunsSheet';
import { WorkflowsAndBriefingSection } from '@/components/schedules/workflow';

const FILTER_OPTIONS: { value: 'all' | 'active' | 'paused'; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'paused', label: 'Pausados' },
];

export default function SchedulesScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string; id?: string }>();
  const sch = useLoad(() => schedApi.list(), [], 30000);
  const chats = useLoad(() => botsApi.chats(), []);
  const bots = useLoad(() => botsApi.bots(), []);
  const [form, setForm] = useState<any>(null);
  const [runsOf, setRunsOf] = useState<any>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [adv, setAdv] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, run] = useAction(toast);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);

  useEffect(() => {
    if (!params.new) return;
    const raf = requestAnimationFrame(() => {
      router.setParams({ new: '' } as any);
      setForm({});
    });
    return () => cancelAnimationFrame(raf);
  }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deep link #/schedules?id=ID ("Abrir rotina e log" do semáforo): abre as execuções da rotina.
  useEffect(() => {
    const id = params.id ? String(params.id) : '';
    if (!id || !Array.isArray(sch.data)) return;
    const found = sch.data.find((x: any) => x.id === id);
    const raf = requestAnimationFrame(() => {
      router.setParams({ id: '' } as any);
      if (found) setRunsOf(found);
      else toast('Rotina não encontrada (pode ter sido apagada).', 'err');
    });
    return () => cancelAnimationFrame(raf);
  }, [params.id, sch.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = Array.isArray(sch.data) ? sch.data : [];
  const list = all.filter((x) => filter === 'all' || (filter === 'paused' ? x.paused : !x.paused));
  const vis = more ? list : list.slice(0, 30);
  const sel = all.find((x) => x.id === detailId);
  const chatList = Array.isArray(chats.data) ? chats.data : [];
  const botList = Array.isArray(bots.data) ? bots.data : [];

  const removeSch = async (x: any) => {
    if (!(await confirmAsk('Remover agendamento?', `Remover #${x.id}?`, 'Remover'))) return;
    await run('d' + x.id, () => schedApi.remove(x.id), 'Removido'); setDetailId(null); sch.reload();
  };
  const togglePause = (x: any) => {
    haptic.light();
    return run('p' + x.id, () => schedApi.patch(x.id, { paused: !x.paused })).then(() => sch.reload());
  };
  const when = (x: any) => (x.cron ? humanCron(x.cron) : x.at ? 'uma vez em ' + dateTime(x.at) : x.webhook ? 'webhook' : x.watch ? `observa a cada ${x.watch.every} min` : '');

  const schedIcon = (x: any): { sf: SFSymbol; fallback: IoniconsName } =>
    x.paused
      ? { sf: 'pause.fill', fallback: 'pause' }
      : x.webhook
        ? { sf: 'link', fallback: 'link' }
        : x.watch
          ? { sf: 'eye', fallback: 'eye-outline' }
          : x.at
            ? { sf: 'clock', fallback: 'time-outline' }
            : { sf: 'calendar', fallback: 'calendar-outline' };

  const color = (x: any) => (x.paused ? t.warn : x.lastRunInfo?.status === 'error' ? t.danger : x.lastRunInfo?.status === 'ok' ? t.ok : t.accent);

  const renderItem = ({ item: x }: { item: any }) => {
    const nextAt = !x.paused && x.cron ? nextCronRun(x.cron) : null;
    const ic = schedIcon(x);
    const c = color(x);
    return (
      <Pressable
        onPress={() => {
          haptic.selection();
          setDetailId(x.id);
        }}
        onLongPress={() => {
          haptic.medium();
          setDetailId(x.id);
        }}
        style={({ pressed }) => [pressed && { opacity: 0.78 }]}
      >
        <Card style={s.card}>
          <View style={kitStyles.row}>
            <View style={[s.ic, { backgroundColor: c + '20' }]}>
              <NativeIcon sf={ic.sf} fallback={ic.fallback} size={18} color={c} weight="semibold" />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[s.title, { color: t.text }]} numberOfLines={2}>{x.description || '#' + x.id}</Text>
              <View style={kitStyles.wrap}>
                {x.paused ? <Badge kind="warn" small>pausado</Badge> : null}
                {x.webhook ? <Badge small>webhook</Badge> : null}
                {x.quiet ? <Badge small>silenciosa</Badge> : null}
                {x.readOnly ? <Badge kind="ok" small>read-only</Badge> : null}
                {x.nudge ? <Badge small>nudge</Badge> : null}
                {x.respectQuietHours ? <Badge small>silêncio</Badge> : null}
                {x.deferred ? <Badge kind="warn" small>adiada</Badge> : null}
                {x.lastRunInfo && x.lastRunInfo.status !== 'ok' ? <Badge kind={STATUS_KIND[x.lastRunInfo.status] || 'muted'} small>{STATUS_LABEL[x.lastRunInfo.status] || x.lastRunInfo.status}</Badge> : null}
              </View>
              <Text style={ops.muted} numberOfLines={2}>
                {[when(x), x.chatTitle, x.botName, nextAt && 'Próximo: ' + dateTime(nextAt)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable
              hitSlop={10}
              onPress={() => togglePause(x)}
              accessibilityLabel={x.paused ? 'Retomar' : 'Pausar'}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <NativeIcon
                sf={x.paused ? 'play.circle.fill' : 'pause.circle'}
                fallback={x.paused ? 'play-circle-outline' : 'pause-circle-outline'}
                size={26}
                color={x.paused ? t.accent : t.muted}
              />
            </Pressable>
          </View>
        </Card>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={vis}
        keyExtractor={(x) => String(x.id)}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={(
          <View style={{ gap: 12, paddingBottom: 6 }}>
            <View style={kitStyles.row}>
              <Text style={[s.heading, { color: t.text }]}>Agendamentos ({list.length})</Text>
              <GlassPill
                label="Novo"
                icon={{ sf: 'plus', fallback: 'add', color: t.accent }}
                onPress={chatList.length ? () => setForm({}) : undefined}
                style={!chatList.length ? { opacity: 0.45 } : undefined}
              />
            </View>
            <ErrorLine error={sch.error} onRetry={() => sch.reload()} />
            <SegmentedControl options={FILTER_OPTIONS} value={filter} onChange={setFilter} />
          </View>
        )}
        ListEmptyComponent={sch.data ? (<Text style={[ops.muted, { textAlign: 'center', marginTop: 24 }]}>Nenhum agendamento. Crie aqui ou peça no chat: “todo dia às 8h me mande…”.</Text>) : undefined}
        ListFooterComponent={(
          <View style={{ gap: 10, marginTop: 8 }}>
            {list.length > 30 ? <SmallBtn block label={more ? 'Mostrar menos' : `Ver todos (${list.length})`} onPress={() => setMore(!more)} /> : null}
            <Pressable
              onPress={() => {
                haptic.selection();
                setAdv(!adv);
              }}
              style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
            >
              <Card style={s.adv}>
                <View style={kitStyles.row}>
                  <View style={[s.advIc, { backgroundColor: t.accent + '1a' }]}>
                    <NativeIcon sf="slider.horizontal.3" fallback="options-outline" size={16} color={t.accent} weight="semibold" />
                  </View>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: 15, flex: 1 }}>Avançado (workflows e briefing)</Text>
                  <NativeIcon
                    sf={adv ? 'chevron.up' : 'chevron.down'}
                    fallback={adv ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={t.muted}
                    weight="semibold"
                  />
                </View>
              </Card>
            </Pressable>
            {adv ? <WorkflowsAndBriefingSection chats={chatList} bots={botList} /> : null}
          </View>
        )}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={sch.refreshing} onRefresh={() => sch.refresh()} tintColor={t.accent} colors={[t.accent]} />}
      />

      <Sheet visible={Boolean(sel)} full title={sel ? '#' + sel.id : ''} onClose={() => setDetailId(null)}>
        {sel ? (
          <>
            <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>{sel.description || '#' + sel.id}</Text>
            <View style={kitStyles.wrap}>
              {sel.paused ? <Badge kind="warn">pausado</Badge> : null}
              {sel.webhook ? <Badge>webhook</Badge> : null}
              {sel.watch ? <Badge>{`observa a cada ${sel.watch.every} min`}</Badge> : null}
              {sel.quiet ? <Badge>silenciosa</Badge> : null}
              {sel.lastRunInfo ? <Badge kind={STATUS_KIND[sel.lastRunInfo.status] || 'muted'}>{STATUS_LABEL[sel.lastRunInfo.status] || sel.lastRunInfo.status}</Badge> : null}
            </View>
            <View style={{ gap: 3 }}>
              {sel.cron || sel.at ? <Text style={[ops.muted, { fontFamily: mono }]}>{sel.cron ? sel.cron : 'uma vez em ' + dateTime(sel.at)}</Text> : null}
              <Text style={ops.muted}>{String(sel.chatId).startsWith('web:') ? 'Web' : 'WhatsApp'} · {sel.chatTitle}{sel.botName ? ' · ' + sel.botName : ''}</Text>
              {!sel.paused && sel.cron && nextCronRun(sel.cron) ? <Text style={ops.muted}>Próximo: {dateTime(nextCronRun(sel.cron)!)}</Text> : null}
              {sel.lastRun ? <Text style={ops.muted}>última {dateTime(sel.lastRun)}</Text> : null}
            </View>
            <MenuRow icon="flash-outline" label="Rodar agora" disabled={busy === 'run' + sel.id} onPress={() => run('run' + sel.id, () => schedApi.run(sel.id), 'Executando agora')} />
            <MenuRow icon={sel.paused ? 'play-outline' : 'pause-outline'} label={sel.paused ? 'Retomar' : 'Pausar'} onPress={() => togglePause(sel)} />
            <MenuRow icon="time-outline" label="Execuções" onPress={() => { const x = sel; setDetailId(null); openAfterClose(() => setRunsOf(x)); }} />
            {sel.webhook && sel.hookToken ? <MenuRow icon="link-outline" label="Copiar URL do webhook" onPress={async () => { await Clipboard.setStringAsync(hookUrl(sel)); toast('Copiado'); }} /> : null}
            <MenuRow icon="create-outline" label="Editar" onPress={() => { const x = sel; setDetailId(null); openAfterClose(() => setForm(x)); }} />
            <MenuRow danger icon="trash-outline" label="Remover" onPress={() => removeSch(sel)} />
          </>
        ) : null}
      </Sheet>
      {form ? <ScheduleForm initial={form} chats={chatList} bots={botList} onClose={() => setForm(null)} onSaved={() => sch.reload()} /> : null}
      {runsOf ? <RunsSheet sch={runsOf} onClose={() => { setRunsOf(null); sch.reload(); }} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  heading: { fontSize: 19, fontWeight: '700', flex: 1, letterSpacing: -0.3 },
  card: { padding: 14 },
  ic: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15.5, fontWeight: '700', letterSpacing: -0.15 },
  adv: { padding: 14 },
  advIc: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
