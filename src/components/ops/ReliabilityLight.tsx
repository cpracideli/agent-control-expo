// Semáforo de confiabilidade: invisível quando tudo está saudável; pílula Liquid Glass só quando há alerta ativo,
// com folha de detalhes e ação corretiva direta. Fonte: GET /api/reliability (sempre 200).
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { api } from '@/lib/api';
import { useDock } from '@/lib/dock';
import { hashToRoute } from '@/lib/ops/nav';
import { reliabilityGet } from '@/lib/ops/util';
import { Badge, Sheet, SmallBtn, iconToSf, kitStyles, useOpsStyles, useToast, type IconName } from './kit';

const CAT: Record<string, { label: string; icon: IconName }> = {
  quiet: { label: 'Rotina quiet', icon: 'calendar-outline' },
  provider: { label: 'Provedor IA', icon: 'sparkles-outline' },
  token: { label: 'Credencial', icon: 'key-outline' },
};
const EMPTY = { available: false, healthy: true, severity: 'ok', alerts: [] as any[] };

export function useReliability() {
  const [data, setData] = useState<any>(EMPTY);
  const load = useCallback(async (fresh = false) => {
    const d = await reliabilityGet(fresh);
    setData(d);
    return d;
  }, []);
  useEffect(() => {
    let alive = true;
    const fetchNow = () => {
      void reliabilityGet(false).then((d) => {
        if (alive) setData(d);
      });
    };
    fetchNow();
    const id = setInterval(() => {
      if (AppState.currentState === 'active') fetchNow();
    }, 60000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') fetchNow();
    });
    return () => {
      alive = false;
      clearInterval(id);
      sub.remove();
    };
  }, []);
  return { data, setData, load };
}

function sinceLabel(a: any) {
  if (!a.since) return '';
  const ts = new Date(a.since).getTime();
  if (!Number.isFinite(ts)) return '';
  const diff = Date.now() - ts;
  const abs = Math.abs(diff);
  const v =
    abs < 3600e3
      ? Math.max(1, Math.round(abs / 60e3)) + ' min'
      : abs < 86400e3
        ? Math.round(abs / 3600e3) + 'h'
        : Math.round(abs / 86400e3) + ' d';
  if (a.category === 'token') return diff < 0 ? 'expira em ' + v : 'expirou há ' + v;
  return 'há ' + v;
}

function AlertCard({
  a,
  onNavigate,
  onSnoozed,
  onRefresh,
}: {
  a: any;
  onNavigate: (href: string) => void;
  onSnoozed: (r: any) => void;
  onRefresh: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const [log, setLog] = useState(false);
  const [busy, setBusy] = useState('');
  const meta = CAT[a.category] || CAT.quiet;
  const sev = a.severity === 'err' ? 'err' : 'warn';
  const col = sev === 'err' ? t.danger : t.warn;

  const secondary = async () => {
    const sec = a.secondary;
    if (!sec) return;
    if (sec.endpoint && sec.method) {
      setBusy('sec');
      try {
        const m = String(sec.method).toUpperCase();
        await api(m, String(sec.endpoint).replace(/^\/admin\//, '/bridge/'), m === 'GET' ? undefined : {});
        toast(sec.label + ': ok');
        onRefresh();
      } catch (e: any) {
        toast(e.message, 'err');
      }
      setBusy('');
    } else {
      onNavigate(sec.href);
    }
  };

  const snooze = async () => {
    setBusy('mute');
    try {
      const r = await api('POST', '/bridge/reliability/snooze', { id: a.id, hours: 6 });
      toast(meta.label + ' silenciado por 6h');
      onSnoozed(r);
    } catch (e: any) {
      toast(e.message, 'err');
    }
    setBusy('');
  };

  return (
    <View
      style={[
        s.card,
        {
          backgroundColor: t.card,
          borderRadius: t.radius,
          borderColor: col + '66',
        },
      ]}
    >
      <View style={kitStyles.row}>
        <View style={[s.ic, { backgroundColor: col + '20' }]}>
          <NativeIcon sf={iconToSf(meta.icon)} fallback={meta.icon} size={16} color={col} weight="semibold" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={kitStyles.wrap}>
            <Text style={[s.title, { color: t.text }]} numberOfLines={2}>
              {a.title || a.short}
            </Text>
            <Badge kind={sev === 'err' ? 'err' : 'warn'}>{meta.label}</Badge>
          </View>
          {sinceLabel(a) ? (
            <Text style={opsStyles.muted}>
              {sinceLabel(a)}
              {a.count > 1 ? ' · ' + a.count + 'x' : ''}
            </Text>
          ) : null}
        </View>
        {a.log ? <SmallBtn label={log ? 'Ocultar' : 'Detalhe'} onPress={() => setLog((v) => !v)} /> : null}
      </View>
      {a.detail ? <Text style={{ color: t.text, fontSize: 13.5, lineHeight: 19 }}>{a.detail}</Text> : null}
      {log && a.log ? (
        <Text selectable style={opsStyles.pre}>
          {a.log}
        </Text>
      ) : null}
      <View style={kitStyles.wrap}>
        {a.action ? (
          <SmallBtn
            variant={sev === 'err' ? 'danger' : 'warn'}
            label={a.action.label}
            onPress={() => onNavigate(a.action.href)}
          />
        ) : null}
        {a.secondary ? (
          <SmallBtn label={a.secondary.label} busy={busy === 'sec'} onPress={secondary} />
        ) : null}
        <SmallBtn icon="notifications-off-outline" label="Silenciar 6h" busy={busy === 'mute'} onPress={snooze} />
      </View>
    </View>
  );
}

export default function ReliabilityLight({
  data,
  setData,
  onChanged,
}: {
  data: any;
  setData: (d: any) => void;
  onChanged?: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const router = useRouter();
  const { dock } = useDock();
  const [open, setOpen] = useState(false);
  const alerts: any[] = Array.isArray(data?.alerts) ? data.alerts : [];
  const n = alerts.length;
  if (!n) return null;

  const sev = alerts.some((a) => a.severity === 'err') ? 'err' : 'warn';
  const col = sev === 'err' ? t.danger : t.warn;
  const first = alerts[0];
  const firstMeta = CAT[first.category] || CAT.quiet;
  const go = (href: string) => {
    const r = hashToRoute(href, dock);
    if (r) {
      setOpen(false);
      router.push(r);
    }
  };
  const onSnoozed = (r: any) => {
    if (r && Array.isArray(r.alerts)) setData({ available: true, ...r });
    else onChanged?.();
  };

  return (
    <>
      <Pressable
        onPress={() => {
          glassHaptic.light();
          setOpen(true);
        }}
        style={({ pressed }) => ({
          opacity: pressed ? 0.8 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        })}
        accessibilityLabel={'Saúde do painel: ' + n + ' alertas'}
      >
        <GlassSurface
          isInteractive
          tintColor={col}
          style={[s.pill, { borderColor: col + '66' }]}
        >
          <View style={[s.dot, { backgroundColor: col }]} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5 }}>
              {n === 1 ? firstMeta.label : n + ' alertas de saúde'}
            </Text>
            <Text style={opsStyles.muted} numberOfLines={1}>
              {first.short || first.title}
            </Text>
          </View>
          <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
        </GlassSurface>
      </Pressable>
      <Sheet visible={open && n > 0} title={'Alertas (' + n + ')'} onClose={() => setOpen(false)} full>
        {alerts.map((a) => (
          <AlertCard key={a.id} a={a} onNavigate={go} onSnoozed={onSnoozed} onRefresh={() => onChanged?.()} />
        ))}
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 20, borderWidth: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { gap: 10, padding: 14, borderWidth: 1 },
  ic: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '700', fontSize: 15, flexShrink: 1 },
});
