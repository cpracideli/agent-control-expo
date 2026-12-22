// Semáforo de confiabilidade: invisível quando tudo está saudável; pílula só quando há alerta ativo,
// com folha de detalhes e ação corretiva direta. Fonte: GET /api/reliability (sempre 200).
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppState } from 'react-native';
import { theme } from '@/constants/theme';
import { api } from '@/lib/api';
import { hashToRoute } from '@/lib/ops/nav';
import { reliabilityGet } from '@/lib/ops/util';
import { Badge, Sheet, SmallBtn, kitStyles, useToast, type IconName } from './kit';

const CAT: Record<string, { label: string; icon: IconName }> = {
  quiet: { label: 'Rotina quiet', icon: 'calendar-outline' },
  provider: { label: 'Provedor IA', icon: 'sparkles-outline' },
  token: { label: 'Credencial', icon: 'key-outline' },
};
const EMPTY = { available: false, healthy: true, severity: 'ok', alerts: [] as any[] };

export function useReliability() {
  const [data, setData] = useState<any>(EMPTY);
  const load = useCallback(async (fresh = false) => { const d = await reliabilityGet(fresh); setData(d); return d; }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (AppState.currentState === 'active') load(); }, 60000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') load(); });
    return () => { clearInterval(id); sub.remove(); };
  }, [load]);
  return { data, setData, load };
}

function sinceLabel(a: any) {
  if (!a.since) return '';
  const t = new Date(a.since).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const v = abs < 3600e3 ? Math.max(1, Math.round(abs / 60e3)) + ' min' : abs < 86400e3 ? Math.round(abs / 3600e3) + 'h' : Math.round(abs / 86400e3) + ' d';
  if (a.category === 'token') return diff < 0 ? 'expira em ' + v : 'expirou há ' + v;
  return 'há ' + v;
}

function AlertCard({ a, onNavigate, onSnoozed, onRefresh }: { a: any; onNavigate: (href: string) => void; onSnoozed: (r: any) => void; onRefresh: () => void }) {
  const toast = useToast();
  const [log, setLog] = useState(false);
  const [busy, setBusy] = useState('');
  const meta = CAT[a.category] || CAT.quiet;
  const sev = a.severity === 'err' ? 'err' : 'warn';
  const col = sev === 'err' ? theme.danger : theme.warn;
  const secondary = async () => {
    const s = a.secondary;
    if (!s) return;
    if (s.endpoint && s.method) {
      setBusy('sec');
      try {
        const m = String(s.method).toUpperCase();
        await api(m, String(s.endpoint).replace(/^\/admin\//, '/bridge/'), m === 'GET' ? undefined : {});
        toast(s.label + ': ok'); onRefresh();
      } catch (e: any) { toast(e.message, 'err'); }
      setBusy('');
    } else onNavigate(s.href);
  };
  const snooze = async () => {
    setBusy('mute');
    try { const r = await api('POST', '/bridge/reliability/snooze', { id: a.id, hours: 6 }); toast(meta.label + ' silenciado por 6h'); onSnoozed(r); }
    catch (e: any) { toast(e.message, 'err'); }
    setBusy('');
  };
  return (
    <View style={[s.card, { borderColor: col + '66' }]}>
      <View style={kitStyles.row}>
        <View style={[s.ic, { backgroundColor: col + '22' }]}><Ionicons name={meta.icon} size={16} color={col} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={kitStyles.wrap}><Text style={s.title} numberOfLines={2}>{a.title || a.short}</Text><Badge kind={sev === 'err' ? 'err' : 'warn'}>{meta.label}</Badge></View>
          {sinceLabel(a) ? <Text style={kitStyles.muted}>{sinceLabel(a)}{a.count > 1 ? ' · ' + a.count + 'x' : ''}</Text> : null}
        </View>
        {a.log ? <SmallBtn label={log ? 'Ocultar log' : 'Detalhe'} onPress={() => setLog((v) => !v)} /> : null}
      </View>
      {a.detail ? <Text style={{ color: theme.text, fontSize: 13.5 }}>{a.detail}</Text> : null}
      {log && a.log ? <Text selectable style={kitStyles.pre}>{a.log}</Text> : null}
      <View style={kitStyles.wrap}>
        {a.action ? <SmallBtn variant={sev === 'err' ? 'danger' : 'warn'} label={a.action.label} onPress={() => onNavigate(a.action.href)} /> : null}
        {a.secondary ? <SmallBtn label={a.secondary.label} busy={busy === 'sec'} onPress={secondary} /> : null}
        <SmallBtn icon="notifications-off-outline" label="Silenciar 6h" busy={busy === 'mute'} onPress={snooze} />
      </View>
    </View>
  );
}

export default function ReliabilityLight({ data, setData, onChanged }: { data: any; setData: (d: any) => void; onChanged?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const alerts: any[] = Array.isArray(data?.alerts) ? data.alerts : [];
  const n = alerts.length;
  useEffect(() => { if (!n) setOpen(false); }, [n]);
  if (!n) return null;
  const sev = alerts.some((a) => a.severity === 'err') ? 'err' : 'warn';
  const col = sev === 'err' ? theme.danger : theme.warn;
  const first = alerts[0];
  const firstMeta = CAT[first.category] || CAT.quiet;
  const go = (href: string) => { const r = hashToRoute(href); if (r) { setOpen(false); router.push(r); } };
  const onSnoozed = (r: any) => { if (r && Array.isArray(r.alerts)) setData({ available: true, ...r }); else onChanged?.(); };
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.pill, { borderColor: col + '77', backgroundColor: col + '18', opacity: pressed ? 0.7 : 1 }]} accessibilityLabel={'Saúde do painel: ' + n + ' alertas'}>
        <View style={[s.dot, { backgroundColor: col }]} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: '800' }}>{n === 1 ? firstMeta.label : n + ' alertas de saúde'}</Text>
          <Text style={kitStyles.muted} numberOfLines={1}>{first.short || first.title}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.muted} />
      </Pressable>
      <Sheet visible={open} title={'Alertas (' + n + ')'} onClose={() => setOpen(false)} full>
        {alerts.map((a) => <AlertCard key={a.id} a={a} onNavigate={go} onSnoozed={onSnoozed} onRefresh={() => onChanged?.()} />)}
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1 },
  ic: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontWeight: '800', flexShrink: 1 },
});
