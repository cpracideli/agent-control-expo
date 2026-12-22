// Cartões da tela Consumo: cotas por provedor, saldo DeepSeek, gasto do mês/teto e resumo por provedor.
import React, { useMemo, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { Badge, SmallBtn, kitStyles } from '@/components/ops/kit';
import { useAction, useLoad, usd } from '@/lib/ops/util';
import { PROVIDER_NAMES } from '@/lib/chat/prov';
import { CLAUDE_KIND_LABEL, ProviderRow, band, colorFor, compact, exportAuditCsv, fmtBalance, fmtDec, metricFields, metricValue, providerKey, resetsIn, usageApi, when } from '@/lib/usage/data';
import { Donut, LimitStatus, Meter, Sparkline, s } from './Charts';

const Metric = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <View style={{ flex: 1, minWidth: 80, gap: 1 }}>
    <Text style={s.mut}>{label}</Text>
    <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{value}</Text>
    {sub ? <Text style={[s.mut, { fontSize: 11 }]}>{sub}</Text> : null}
  </View>
);
const Models = ({ list }: { list?: string[] }) => (Array.isArray(list) && list.length > 0 ? <Text style={[s.mut, { marginTop: 4 }]}>{list.join(', ')}</Text> : null);

export function ClaudeMeters({ d }: { d: any }) {
  return <>{(d?.claude?.limits || []).map((l: any) => <Meter key={l.kind} label={CLAUDE_KIND_LABEL[l.kind] || l.kind} percent={l.percent} resetsAt={l.resetsAt} />)}</>;
}
export function AgyMeters({ d }: { d: any }) {
  return <>{(d?.antigravity?.groups || []).map((g: any) => <Meter key={g.label + g.resetsAt} label={g.label} percent={g.percent} resetsAt={g.resetsAt} sub={`${g.models?.length || 0} modelos`} />)}</>;
}

export function CopilotBody({ cp }: { cp: any }) {
  const quotas: any[] = Array.isArray(cp.quotas) ? cp.quotas : [];
  const m = cp.month || {};
  const hasMonth = (m.tokens || 0) > 0 || (m.credits || 0) > 0 || (m.requests || 0) > 0;
  return (
    <View style={{ gap: 10 }}>
      {quotas.map((q) => (q.unlimited ? (
        <View style={[s.row, { justifyContent: 'space-between' }]} key={q.id || q.label}>
          <Text style={{ color: theme.text, fontSize: 14 }}>{q.label}</Text><Badge kind="ok">Ilimitado</Badge>
        </View>
      ) : (
        <Meter key={q.id || q.label} label={q.label} percent={q.percent} resetsAt={q.resetsAt || cp.resetsAt}
          sub={q.entitlement > 0 ? `${q.used ?? 0}/${q.entitlement} créd.` : undefined} />
      )))}
      {hasMonth && (
        <View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Metric label="Mês atual" value={compact(m.tokens) + ' tok'} sub={m.cacheRead > 0 ? `+${compact(m.cacheRead)} cache` : undefined} />
            <Metric label="Créditos AIU" value={fmtDec(m.credits)} />
            <Metric label="Pedidos" value={fmtDec(m.requests)} />
          </View>
          <Models list={m.models} />
        </View>
      )}
    </View>
  );
}

export function OpencodeBody({ oc }: { oc: any }) {
  const m = oc.month || {};
  const hasActivity = (m.tokens || 0) > 0 || (m.runs || 0) > 0 || (m.messages || 0) > 0 || (m.cacheRead || 0) > 0;
  const isPaid = oc.plan === 'paid';
  const costUsd = Number(m.costUsd) || 0;
  const showFreeCost = !isPaid && costUsd === 0;
  const est = oc.estimate;
  const windowHours = est?.windowHours || 24;
  const estLabel = `Uso estimado (${windowHours}h)` + (est?.model ? ` · ${est.model}` : '');
  const modelEntries = oc.models && typeof oc.models === 'object'
    ? Object.entries<any>(oc.models).filter(([, i]) => i && typeof i === 'object').sort(([ia, a], [ib, b]) => {
      const la = a.rateLimited ? 1 : 0, lb = b.rateLimited ? 1 : 0;
      if (la !== lb) return lb - la;
      const pa = Number(a.estimate?.percent ?? -1), pb = Number(b.estimate?.percent ?? -1);
      if (pa !== pb) return pb - pa;
      return ia.localeCompare(ib);
    }) : [];
  const showModelStatuses = modelEntries.length > 1 || Boolean(oc.partialRateLimited) || modelEntries.some(([, i]) => i.rateLimited);
  const hasRuns = m.runs != null;
  const stepsPart = hasRuns && m.messages > 0 && m.messages !== m.runs ? `${compact(m.messages)} passos LLM` : '';
  const sessionsPart = m.sessions > 0 ? `${compact(m.sessions)} sessões` : '';
  const runsSub = [stepsPart, sessionsPart].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 10 }}>
      {oc.error ? (
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <Ionicons name="warning-outline" size={13} color={theme.warn} style={{ marginTop: 2 }} />
          <Text style={{ color: theme.warn, fontSize: 12.5, flex: 1 }}>{oc.error}{oc.limitHitAt ? ` (${when(oc.limitHitAt)})` : ''}</Text>
        </View>
      ) : (
        <>
          <LimitStatus v={oc} />
          <Text style={s.mut}>{isPaid ? 'Plano pago / API (cobrança conforme provedor)' : 'Modelos gratuitos (sem cota fixa exibida via API)'}</Text>
        </>
      )}
      {est && est.percent != null && (
        <Meter label={estLabel} percent={est.percent} resetsAt={est.freesAt || undefined}
          sub={est.limit ? `~${est.used}/${est.limit} chamadas (estimativa, ${est.samples} limite(s) observado(s))` : undefined} />
      )}
      {showModelStatuses && (
        <View style={{ gap: 6 }} accessibilityLabel="Status por modelo">
          {modelEntries.map(([modelId, info]) => {
            const mEst = info.estimate;
            const limited = Boolean(info.rateLimited) || (mEst?.percent >= 100 && (!mEst.freesAt || new Date(mEst.freesAt).getTime() > Date.now()));
            const parts: string[] = [];
            if (limited && mEst?.freesAt) parts.push(resetsIn(mEst.freesAt));
            else if (!limited && mEst?.percent != null) parts.push(`${Math.round(mEst.percent)}%`);
            if (mEst?.limit && mEst?.used != null) parts.push(`${mEst.used}/${mEst.limit}`);
            return (
              <View key={modelId} style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={{ color: theme.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{modelId}</Text>
                {parts.length > 0 && <Text style={s.mut}>{parts.join(' · ')}</Text>}
                <Badge kind={limited ? 'err' : 'ok'} small>{limited ? 'No limite' : 'Disponível'}</Badge>
              </View>
            );
          })}
        </View>
      )}
      {hasActivity ? (
        <View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Metric label="Tokens" value={compact(m.tokens)} sub={m.cacheRead > 0 ? `+${compact(m.cacheRead)} cache` : undefined} />
            <Metric label={hasRuns ? 'Turnos' : 'Passos LLM'} value={compact(hasRuns ? m.runs : m.messages)} sub={runsSub || undefined} />
            <Metric label="Custo" value={showFreeCost ? 'Grátis' : usd(costUsd)} />
          </View>
          <Models list={m.models} />
        </View>
      ) : <Text style={s.mut}>Nenhuma execução registrada neste mês.</Text>}
    </View>
  );
}

export function DeepseekBody({ ds }: { ds: any }) {
  const currency = ds.currency || 'USD';
  const num = (v: any) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const topped = num(ds.toppedUpBalance), granted = num(ds.grantedBalance);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Metric label="Saldo atual" value={fmtBalance(ds.totalBalance, currency)} />
        {topped != null && topped > 0 && <Metric label="Recarregado" value={fmtBalance(topped, currency)} />}
        {granted != null && granted > 0 && <Metric label="Bônus" value={fmtBalance(granted, currency)} />}
      </View>
      {ds.isAvailable === false && <Text style={{ color: theme.danger, fontSize: 12.5 }}>Conta sem créditos disponíveis para novas requisições.</Text>}
    </View>
  );
}

export function BudgetAlert({ sp }: { sp?: any }) {
  const lim = sp?.monthlyLimitUsd || 0;
  if (!sp || lim <= 0 || (sp.monthSpendUsd <= lim && sp.monthForecastUsd <= lim)) return null;
  const over = sp.monthSpendUsd > lim;
  const c = over ? theme.danger : theme.warn;
  return (
    <View style={[s.row, { padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c + '66', backgroundColor: c + '1a', alignItems: 'flex-start' }]} accessibilityRole="alert">
      <Ionicons name="warning-outline" size={16} color={c} />
      <Text style={{ color: theme.text, flex: 1, fontSize: 13.5 }}>
        {over ? `Teto mensal estourado: ${usd(sp.monthSpendUsd)} de ${usd(lim)}.` : `A previsão do mês (${usd(sp.monthForecastUsd)}) passa do teto de ${usd(lim)}.`}
      </Text>
    </View>
  );
}

export function SpendingBody({ spending, routineForecasts, onSaved, toast }: { spending: any; routineForecasts?: any[]; onSaved?: () => void; toast: (t: string, k?: 'ok' | 'err') => void }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(String(spending?.monthlyLimitUsd ?? 0));
  const [alertUsd, setAlertUsd] = useState(String(spending?.taskAlertUsd ?? 5));
  const [pause, setPause] = useState(Boolean(spending?.pauseRoutinesOnLimit));
  const [busy, run] = useAction(toast);
  const tasks = useLoad(() => usageApi.tasks(), [], 60000);
  const byBot = useMemo(() => {
    const m = new Map<string, { name: string; cost: number; n: number }>();
    for (const t of Array.isArray(tasks.data) ? tasks.data : []) {
      const k = t.botName || t.bot || '—';
      const x = m.get(k) || { name: k, cost: 0, n: 0 };
      x.cost += t.cost || 0; x.n += 1; m.set(k, x);
    }
    return [...m.values()].filter((b) => b.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 8);
  }, [tasks.data]);
  const lim = spending.monthlyLimitUsd || 0;
  const pct = (v: number) => (lim > 0 ? Math.min(100, (v / lim) * 100) : 0);
  const maxBot = Math.max(0.0001, ...byBot.map((b) => b.cost));
  const routines = (routineForecasts || []).filter((r) => r.projectedMonthlyUsd > 0);
  const num = (v: string) => Number(v.replace(',', '.')) || 0;
  const bandColor = { ok: theme.ok, warn: theme.warn, err: theme.danger }[band(pct(spending.monthSpendUsd))];
  const save = async () => {
    const r = await run('sp', () => usageApi.saveSpending({ monthlyLimitUsd: num(limit), taskAlertUsd: num(alertUsd), pauseRoutinesOnLimit: pause }), 'Orçamento atualizado');
    if (r) { setOpen(false); onSaved?.(); }
  };
  const sub = (t: string) => <Text style={[s.mut, { fontWeight: '700' }]}>{t}</Text>;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Metric label="Gasto" value={usd(spending.monthSpendUsd || 0)} sub={`${spending.monthRuns || 0} execuções`} />
        <Metric label="Previsão" value={usd(spending.monthForecastUsd || 0)} />
        {lim > 0 ? <Metric label="Teto" value={usd(lim)} sub={`${Math.round(pct(spending.monthSpendUsd))}% usado`} /> : <Metric label="Teto" value="Sem teto" />}
      </View>
      {lim > 0 && (
        <View style={s.track} accessibilityRole="progressbar" accessibilityLabel="Gasto do mês contra o teto">
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct(spending.monthForecastUsd)}%`, backgroundColor: theme.border, borderRadius: 4 }} />
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct(spending.monthSpendUsd)}%`, backgroundColor: bandColor, borderRadius: 4 }} />
        </View>
      )}
      {byBot.length > 0 && (
        <View style={{ gap: 6 }}>
          {sub('Por bot (tarefas recentes)')}
          {byBot.map((b) => (
            <View key={b.name} style={s.row}>
              <Text style={{ color: theme.text, fontSize: 13, width: 92 }} numberOfLines={1}>{b.name}</Text>
              <View style={[s.track, { flex: 1, height: 6 }]}><View style={{ width: `${(b.cost / maxBot) * 100}%`, height: '100%', backgroundColor: theme.accent, borderRadius: 3 }} /></View>
              <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '700', minWidth: 52, textAlign: 'right' }}>{usd(b.cost)}</Text>
            </View>
          ))}
        </View>
      )}
      {routines.length > 0 && (
        <View style={{ gap: 6 }}>
          {sub('Projeção por rotina')}
          {routines.map((r) => (
            <View key={r.id} style={[s.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '700' }} numberOfLines={2}>{r.description}</Text>
                <Text style={s.mut}>~{r.estMonthlyRuns} exec/mês · média {usd(r.avgCostUsd)}</Text>
              </View>
              <Badge>{usd(r.projectedMonthlyUsd)}/mês</Badge>
            </View>
          ))}
        </View>
      )}
      <Pressable onPress={() => setOpen(!open)} style={s.row} accessibilityRole="button">
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.accent} />
        <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '700' }}>Configurar teto e alertas</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <View style={{ gap: 4 }}>
            <Text style={s.mut}>Teto mensal (USD) · 0 = sem limite</Text>
            <TextInput style={kitStyles.input} keyboardType="decimal-pad" value={limit} onChangeText={setLimit} placeholderTextColor={theme.muted} />
          </View>
          <View style={{ gap: 4 }}>
            <Text style={s.mut}>Alerta por tarefa (USD) · avisa se uma tarefa passar deste valor</Text>
            <TextInput style={kitStyles.input} keyboardType="decimal-pad" value={alertUsd} onChangeText={setAlertUsd} placeholderTextColor={theme.muted} />
          </View>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={{ color: theme.text, fontSize: 14, flex: 1 }}>Pausar rotinas automáticas não urgentes ao atingir o teto</Text>
            <Switch value={pause} onValueChange={setPause} trackColor={{ true: theme.accent, false: theme.border }} />
          </View>
          <SmallBtn label="Salvar" icon="save-outline" variant="primary" busy={busy === 'sp'} onPress={save} />
        </View>
      )}
    </View>
  );
}

export function CsvButton({ toast }: { toast: (t: string, k?: 'ok' | 'err') => void }) {
  const [busy, run] = useAction(toast);
  return <SmallBtn label="CSV" icon="download-outline" busy={busy === 'csv'} onPress={() => { run('csv', () => exportAuditCsv(1000)); }} />;
}

export function ProviderSummary({ providers, series }: { providers: ProviderRow[]; series?: boolean }) {
  if (!providers.length) return <Text style={s.mut}>Nenhum provider configurado ou com métricas registradas.</Text>;
  const slices = providers.map((p, i) => ({ key: p.key, value: p.total.tokens || 0, color: colorFor(p.key, i) }));
  const totalTok = slices.reduce((a, b) => a + b.value, 0);
  return (
    <View style={{ gap: 10 }}>
      {totalTok > 0 && (
        <View style={[s.row, { gap: 14 }]}>
          <Donut slices={slices} center={compact(totalTok)} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={s.mut}>Tokens por provedor</Text>
            {slices.filter((x) => x.value > 0).map((x) => (
              <View key={x.key} style={s.row}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: x.color }} />
                <Text style={{ color: theme.text, fontSize: 12.5, flex: 1 }} numberOfLines={1}>{providers.find((p) => p.key === x.key)?.name}</Text>
                <Text style={s.mut}>{Math.round((x.value / totalTok) * 100)}%</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {providers.map((p, i) => {
        const key = providerKey(p.id);
        const t = p.total;
        const hasMetrics = metricFields.some((f) => (t as any)[f] != null) || t.msgs != null || t.credits != null;
        const hasHistory = p.days.some((d) => metricFields.some((f) => (d as any)[f] != null) || d.msgs != null || d.credits != null);
        const estimated = key === 'antigravity' || key === 'deepseek';
        const showCredits = t.cost == null && (t.credits != null || key === 'copilot');
        const runsVal = metricValue(t, 'runs');
        return (
          <View key={key} style={{ backgroundColor: theme.cardAlt, borderRadius: 12, padding: 10, gap: 8 }}>
            <View style={s.row}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colorFor(key, i) }} />
              <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '800', flex: 1 }} numberOfLines={1}>{p.name}</Text>
              <Sparkline values={p.days.slice(-14).map((d) => d.tokens ?? null)} color={colorFor(key, i)} />
            </View>
            {hasMetrics ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Metric label="Tokens" value={t.tokens == null ? '—' : compact(t.tokens)} sub={(t.cacheRead || 0) > 0 ? `+${compact(t.cacheRead)} cache` : undefined} />
                <Metric label={t.msgs != null && t.runs == null ? (key === 'opencode' ? 'Passos LLM' : 'Respostas') : 'Execuções'}
                  value={runsVal == null ? '—' : compact(runsVal)}
                  sub={t.runs != null && (t.msgs || 0) > 0 && t.msgs !== t.runs ? (key === 'opencode' ? `${compact(t.msgs)} passos LLM` : `${compact(t.msgs)} respostas`) : undefined} />
                <Metric label={showCredits ? 'Créditos AIU' : estimated ? 'Custo estimado' : 'Custo'}
                  value={showCredits ? (t.credits == null ? '—' : fmtDec(t.credits)) : (t.cost == null ? '—' : `${estimated ? '~' : ''}${usd(t.cost)}`)} />
              </View>
            ) : <Text style={s.mut}>{hasHistory ? 'Sem totais agregados; consulte o histórico abaixo.' : 'Sem métricas disponíveis.'}</Text>}
          </View>
        );
      })}
    </View>
  );
}

export const providerTitle = (id: string) => (PROVIDER_NAMES as any)[id] || id;
