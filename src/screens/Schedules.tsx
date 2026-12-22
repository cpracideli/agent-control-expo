// Agendamentos: rotinas (cron, uma vez, webhook, watch), execuções, pausa/retoma, e seção avançada de workflows/briefing.
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { theme } from '@/constants/theme';
import { hookUrl, schedApi, botsApi } from '@/lib/bots/api';
import { STATUS_KIND, STATUS_LABEL, humanCron, nextCronRun } from '@/lib/bots/cron';
import { dateTime, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, MenuRow, Sheet, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useToast } from '@/components/ops/kit';
import ScheduleForm from '@/components/schedules/ScheduleForm';
import RunsSheet from '@/components/schedules/RunsSheet';
import { WorkflowsAndBriefingSection } from '@/components/schedules/workflow';

export default function SchedulesScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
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

  useEffect(() => { if (params.new) { setForm({}); router.setParams({ new: '' } as any); } }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = sch.data || [];
  const list = all.filter((x) => filter === 'all' || (filter === 'paused' ? x.paused : !x.paused));
  const vis = more ? list : list.slice(0, 30);
  const sel = all.find((x) => x.id === detailId);
  const chatList = chats.data || [];
  const botList = bots.data || [];

  const removeSch = async (x: any) => {
    if (!(await confirmAsk('Remover agendamento?', `Remover #${x.id}?`, 'Remover'))) return;
    await run('d' + x.id, () => schedApi.remove(x.id), 'Removido'); setDetailId(null); sch.reload();
  };
  const togglePause = (x: any) => run('p' + x.id, () => schedApi.patch(x.id, { paused: !x.paused })).then(() => sch.reload());
  const when = (x: any) => (x.cron ? humanCron(x.cron) : x.at ? 'uma vez em ' + dateTime(x.at) : x.webhook ? 'webhook' : x.watch ? `observa a cada ${x.watch.every} min` : '');

  const icon = (x: any) => (x.paused ? 'pause' : x.webhook ? 'link' : x.watch ? 'eye-outline' : x.at ? 'time-outline' : 'calendar-outline') as any;
  const color = (x: any) => (x.paused ? theme.warn : x.lastRunInfo?.status === 'error' ? theme.danger : x.lastRunInfo?.status === 'ok' ? theme.ok : theme.accent);

  const renderItem = ({ item: x }: { item: any }) => {
    const nextAt = !x.paused && x.cron ? nextCronRun(x.cron) : null;
    return (
      <Pressable onPress={() => setDetailId(x.id)} onLongPress={() => { haptic('medium'); setDetailId(x.id); }} style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
        <View style={kitStyles.row}>
          <View style={[s.ic, { backgroundColor: color(x) + '26' }]}><Ionicons name={icon(x)} size={18} color={color(x)} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.title} numberOfLines={2}>{x.description || '#' + x.id}</Text>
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
            <Text style={kitStyles.muted} numberOfLines={2}>
              {[when(x), x.chatTitle, x.botName, nextAt && 'Próximo: ' + dateTime(nextAt)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Pressable hitSlop={10} onPress={() => togglePause(x)} accessibilityLabel={x.paused ? 'Retomar' : 'Pausar'}>
            <Ionicons name={x.paused ? 'play-circle-outline' : 'pause-circle-outline'} size={26} color={theme.muted} />
          </Pressable>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={vis}
        keyExtractor={(x) => String(x.id)}
        renderItem={renderItem}
        ListHeaderComponent={(
          <View style={{ gap: 10, paddingBottom: 6 }}>
            <View style={kitStyles.row}>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Agendamentos ({list.length})</Text>
              <SmallBtn variant="primary" icon="add" label="Novo" disabled={!chatList.length} onPress={() => setForm({})} />
            </View>
            <ErrorLine error={sch.error} onRetry={() => sch.reload()} />
            <View style={kitStyles.wrap}>
              {([['all', 'Todos'], ['active', 'Ativos'], ['paused', 'Pausados']] as const).map(([k, l]) => <Chip key={k} label={l} on={filter === k} onPress={() => setFilter(k)} />)}
            </View>
          </View>
        )}
        ListEmptyComponent={sch.data ? (<Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 24 }]}>Nenhum agendamento. Crie aqui ou peça no chat: "todo dia às 8h me mande…".</Text>) : undefined}
        ListFooterComponent={(
          <View style={{ gap: 10, marginTop: 8 }}>
            {list.length > 30 ? <SmallBtn block label={more ? 'Mostrar menos' : `Ver todos (${list.length})`} onPress={() => setMore(!more)} /> : null}
            <Pressable onPress={() => setAdv(!adv)} style={[kitStyles.row, s.adv]}>
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }}>Avançado (workflows e briefing)</Text>
              <Ionicons name={adv ? 'chevron-up' : 'chevron-down'} size={17} color={theme.muted} />
            </Pressable>
            {adv ? <WorkflowsAndBriefingSection chats={chatList} bots={botList} /> : null}
          </View>
        )}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={sch.refreshing} onRefresh={() => sch.refresh()} tintColor={theme.accent} />}
      />

      <Sheet visible={Boolean(sel)} full title={sel ? '#' + sel.id : ''} onClose={() => setDetailId(null)}>
        {sel ? (
          <>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{sel.description || '#' + sel.id}</Text>
            <View style={kitStyles.wrap}>
              {sel.paused ? <Badge kind="warn">pausado</Badge> : null}
              {sel.webhook ? <Badge>webhook</Badge> : null}
              {sel.watch ? <Badge>{`observa a cada ${sel.watch.every} min`}</Badge> : null}
              {sel.quiet ? <Badge>silenciosa</Badge> : null}
              {sel.lastRunInfo ? <Badge kind={STATUS_KIND[sel.lastRunInfo.status] || 'muted'}>{STATUS_LABEL[sel.lastRunInfo.status] || sel.lastRunInfo.status}</Badge> : null}
            </View>
            <View style={{ gap: 3 }}>
              {sel.cron || sel.at ? <Text style={[kitStyles.muted, { fontFamily: 'monospace' }]}>{sel.cron ? sel.cron : 'uma vez em ' + dateTime(sel.at)}</Text> : null}
              <Text style={kitStyles.muted}>{String(sel.chatId).startsWith('web:') ? 'Web' : 'WhatsApp'} · {sel.chatTitle}{sel.botName ? ' · ' + sel.botName : ''}</Text>
              {!sel.paused && sel.cron && nextCronRun(sel.cron) ? <Text style={kitStyles.muted}>Próximo: {dateTime(nextCronRun(sel.cron)!)}</Text> : null}
              {sel.lastRun ? <Text style={kitStyles.muted}>última {dateTime(sel.lastRun)}</Text> : null}
            </View>
            <MenuRow icon="flash-outline" label="Rodar agora" disabled={busy === 'run' + sel.id} onPress={() => run('run' + sel.id, () => schedApi.run(sel.id), 'Executando agora')} />
            <MenuRow icon={sel.paused ? 'play-outline' : 'pause-outline'} label={sel.paused ? 'Retomar' : 'Pausar'} onPress={() => togglePause(sel)} />
            <MenuRow icon="time-outline" label="Execuções" onPress={() => { setDetailId(null); setRunsOf(sel); }} />
            {sel.webhook && sel.hookToken ? <MenuRow icon="link-outline" label="Copiar URL do webhook" onPress={async () => { await Clipboard.setStringAsync(hookUrl(sel)); toast('Copiado'); }} /> : null}
            <MenuRow icon="create-outline" label="Editar" onPress={() => { setDetailId(null); setForm(sel); }} />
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
  card: { padding: 12, borderRadius: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  ic: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontSize: 15, fontWeight: '700' },
  adv: { padding: 12, borderRadius: 14, backgroundColor: theme.card },
});
