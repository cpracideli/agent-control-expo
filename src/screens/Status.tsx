// Estado do sistema: semáforo montado só com endpoints existentes (somente leitura).
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import { ops } from '@/lib/ops/bridge';
import { agoLong as ago, useLoad } from '@/lib/ops/util';
import { ErrorLine, Page, Section, kindColor, kitStyles, type Kind } from '@/components/ops/kit';
import ReliabilityLight, { useReliability } from '@/components/ops/ReliabilityLight';

const KIND: Record<string, Kind> = { ok: 'ok', warn: 'warn', err: 'err', n: 'muted' };
const WORD: Record<string, string> = { ok: 'OK', warn: 'Atenção', err: 'Falha', n: '—' };

function Light({ state, title, detail }: { state: string; title: string; detail: string }) {
  const c = kindColor(KIND[state] || 'muted');
  return (
    <View style={s.row}>
      <View style={[s.dot, { backgroundColor: c, shadowColor: c }]} />
      <View style={{ flex: 1 }}><Text style={{ color: theme.text, fontWeight: '700' }}>{title}</Text><Text style={kitStyles.muted}>{detail}</Text></View>
      <Text style={{ color: c, fontSize: 12, fontWeight: '800' }}>{WORD[state]}</Text>
    </View>
  );
}

export default function StatusScreen() {
  const rel = useReliability();
  const ov = useLoad(() => ops.overview(), [], 15000);
  const app = useLoad(() => ops.coolifyStatus(), [], 30000);
  const prov = useLoad(() => ops.providers(), [], 60000);
  const use = useLoad(() => ops.usage(), [], 60000);
  const sch = useLoad(() => ops.schedules(), [], 60000);
  const [pulling, setPulling] = useState(false);

  const rows = useMemo(() => {
    const r: any[] = [];
    const o = ov.data;
    r.push(ov.error ? { s: 'err', t: 'Ponte (claude-zap)', d: ov.error } : o ? { s: 'ok', t: 'Ponte (claude-zap)', d: `v${String(o.version).slice(0, 7)} · ${o.running.length} em execução · ${o.storage?.pendingJobs ?? 0} jobs na fila` } : { s: 'n', t: 'Ponte (claude-zap)', d: 'verificando…' });
    const aiStatus = o?.aiMemory?.status;
    const aiOptional = aiStatus === 'não instalado' || aiStatus === 'off';
    r.push(o ? { s: aiStatus === 'ok' ? 'ok' : aiOptional ? 'n' : 'warn', t: 'Memória (ai-memory)', d: aiOptional ? 'opcional · ' + aiStatus : `${aiStatus} · ${o.aiMemory?.restarts || 0} reinícios` } : { s: 'n', t: 'Memória (ai-memory)', d: '…' });
    if (o?.disk?.usedPct != null) {
      r.push({ s: o.disk.usedPct >= 90 ? 'err' : o.disk.usedPct >= 80 ? 'warn' : 'ok', t: 'Disco', d: `${o.disk.usedPct}% usado · ${o.disk.freeGb} GB livres` });
    }
    const st = String(app.data?.status || '');
    const coolifyMissing = app.error && /não configurad/i.test(app.error);
    r.push(coolifyMissing ? { s: 'n', t: 'Coolify', d: 'opcional · não configurado' } : app.error ? { s: 'err', t: 'Coolify / painel', d: app.error } : st ? { s: st.startsWith('running') ? (/unhealthy/.test(st) ? 'warn' : 'ok') : 'err', t: 'Coolify / painel', d: st } : { s: 'n', t: 'Coolify / painel', d: '…' });
    for (const p of prov.data?.providers || []) {
      const bad = !p.installed;
      r.push({ s: bad ? 'warn' : 'ok', t: 'Provedor · ' + p.name, d: bad ? 'não configurado' : `v${String(p.version || '').split(' ')[0]}${p.id === prov.data.defaultProvider ? ' · padrão' : ''}` });
    }
    const agyInstalled = Boolean(prov.data?.providers?.find((p: any) => p.id === 'antigravity')?.installed);
    const u = use.data;
    if (u) {
      if (agyInstalled || (u.antigravity && !u.antigravity.error)) {
        r.push({ s: u.antigravity?.error ? (u.antigravity.stale ? 'warn' : 'err') : 'ok', t: 'Antigravity (cota)', d: u.antigravity?.error ? 'dado antigo: ' + u.antigravity.error : 'leitura em dia' });
      }
      r.push({ s: u.claude?.error ? 'warn' : 'ok', t: 'Claude (limites)', d: u.claude?.error || 'leitura em dia' });
      if (u.copilot) {
        const qs = Array.isArray(u.copilot.quotas) ? u.copilot.quotas : [];
        const maxQ = Math.max(0, ...qs.filter((q: any) => !q.unlimited && q.percent != null).map((q: any) => q.percent));
        const cpState = u.copilot.error ? (u.copilot.stale ? 'warn' : 'err') : maxQ >= 85 ? 'warn' : 'ok';
        const cpDetail = u.copilot.error
          ? (u.copilot.stale ? 'dado antigo: ' : '') + u.copilot.error
          : [u.copilot.planLabel || u.copilot.plan, ...qs.map((q: any) => `${q.label} ${q.unlimited ? '∞' : q.percent + '%'}`)].filter(Boolean).join(' · ') || 'leitura em dia';
        r.push({ s: cpState, t: 'GitHub Copilot (cota)', d: cpDetail });
      }
      if (u.opencode) {
        const oc = u.opencode;
        const limitedModels = Array.isArray(oc.limitedModels) ? oc.limitedModels.filter(Boolean) : [];
        const partial = !oc.rateLimited && (Boolean(oc.partialRateLimited) || limitedModels.length > 0);
        const ocState = oc.rateLimited ? 'warn' : oc.error ? 'err' : 'ok';
        const planText = oc.planLabel || (oc.plan === 'paid' ? 'Pago / API' : 'Gratuito');
        const monthCount = oc.month?.runs != null
          ? (oc.month.runs > 0 ? `${oc.month.runs} turnos no mês` : '')
          : (oc.month?.messages ? `${oc.month.messages} passos no mês` : '');
        const partialNote = partial
          ? (limitedModels.length ? `limite parcial (${limitedModels.join(', ')}; outros disponíveis)` : 'limite parcial em modelo secundário')
          : '';
        const ocDetail = oc.rateLimited
          ? (oc.error || [planText, limitedModels.length ? `limite atingido (${limitedModels.join(', ')})` : 'limite atingido'].filter(Boolean).join(' · '))
          : (oc.error || [planText, partialNote, monthCount].filter(Boolean).join(' · '));
        r.push({ s: ocState, t: 'OpenCode', d: ocDetail });
      }
      if (u.deepseekBalance?.ok) {
        const b = u.deepseekBalance;
        const bal = Number(b.totalBalance);
        const cur = b.currency || 'USD';
        const fmtBal = Number.isFinite(bal) ? (cur === 'USD' ? `$${bal.toFixed(2)}` : `${bal.toFixed(2)} ${cur}`) : '—';
        r.push({
          s: b.isAvailable === false ? 'err' : (Number.isFinite(bal) && bal < 0.25 ? 'warn' : 'ok'),
          t: 'DeepSeek (saldo)',
          d: b.isAvailable === false ? `sem saldo (${fmtBal})` : `${fmtBal} disponíveis`,
        });
      }
      const sp = u.spending;
      if (sp) r.push({ s: sp.limitReached ? 'err' : sp.monthlyLimitUsd && sp.monthForecastUsd > sp.monthlyLimitUsd ? 'warn' : 'ok', t: 'Orçamento do mês', d: `$${sp.monthSpendUsd.toFixed(2)} gasto · previsão $${sp.monthForecastUsd.toFixed(2)}${sp.monthlyLimitUsd ? ' · teto $' + sp.monthlyLimitUsd : ''}` });
    }
    const allScheds = Array.isArray(sch.data) ? sch.data : [];
    const scoreSched = (s: any) => {
      const bad = s.lastStatus && !['ok', 'quiet'].includes(s.lastStatus);
      const key = /backup|watchdog|briefing|email|mail/i.test(String(s.description || '')) || s.webhook;
      return (bad ? 100 : 0) + (key ? 20 : 0) + (!s.paused ? 10 : 0) + (s.lastRun ? 5 : 0);
    };
    const topScheds = [...allScheds].sort((a: any, b: any) => scoreSched(b) - scoreSched(a)).slice(0, 6);
    for (const s of topScheds) {
      const bad = s.lastStatus && !['ok', 'quiet'].includes(s.lastStatus);
      r.push({ s: bad ? 'err' : s.paused ? 'warn' : 'ok', t: s.description || s.id, d: s.paused ? 'rotina pausada' : `última execução ${ago(s.lastRun)} (${s.lastStatus || '—'})` });
    }
    return r;
  }, [ov.data, ov.error, app.data, app.error, prov.data, use.data, sch.data]);

  const worst = rows.some((x) => x.s === 'err') ? 'err' : rows.some((x) => x.s === 'warn') ? 'warn' : 'ok';
  const wc = kindColor(KIND[worst]);
  return (
    <Page refreshing={pulling} onRefresh={async () => { setPulling(true); await Promise.all([ov.reload(), app.reload(), prov.reload(), use.reload(), sch.reload(), rel.load(true)]); setPulling(false); }}>
      <ReliabilityLight data={rel.data} setData={rel.setData} onChanged={() => rel.load(true)} />
      <ErrorLine error={ov.error ? 'Ponte: ' + ov.error : undefined} onRetry={() => ov.reload()} />
      <Section icon="pulse-outline" title="Estado do sistema" right={<View style={[s.pill, { borderColor: wc }]}><Text style={{ color: wc, fontWeight: '800', fontSize: 12 }}>{worst === 'ok' ? 'Tudo certo' : worst === 'warn' ? 'Há avisos' : 'Há falhas'}</Text></View>}>
        {rows.map((x, i) => <Light key={i} state={x.s} title={x.t} detail={x.d} />)}
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
});
