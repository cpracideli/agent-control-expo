// Cotas e limites dos provedores (Claude, Antigravity, Copilot, OpenCode, DeepSeek) a partir de /bridge/usage.
// Usa getProviderPickerLimit (src/lib/chat/providerLimits) para sinalizar provedores esgotados.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { Badge, ErrorLine, Skeleton, kitStyles, useOpsStyles } from '@/components/ops/kit';
import { useLoad } from '@/lib/ops/util';
import { formatResetInfo, getProviderPickerLimit } from '@/lib/chat/providerLimits';
import { provApi, pressureKind } from '@/lib/providers/api';
import ProvIcon from './ProvIcon';
import { Card, Hint } from './form';

const CLAUDE_KIND: Record<string, string> = {
  session: 'Sessão atual (5 h)',
  weekly: 'Semana (todos os modelos)',
  weekly_opus: 'Semana (Opus)',
  weekly_sonnet: 'Semana (Sonnet)',
};

function Meter({
  label,
  percent,
  resetsAt,
  sub,
  now,
}: {
  label: string;
  percent?: number | null;
  resetsAt?: string | null;
  sub?: string;
  now: number;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const k = pressureKind(pct, 100);
  const color = k === 'err' ? t.danger : k === 'warn' ? t.warn : t.ok;
  const info = formatResetInfo(resetsAt, now);
  const footer = [
    resetsAt ? (info.expired ? 'janela renovada' : `renova em ${info.compactCountdown} (${info.resetAtLabel})`) : '',
    sub,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ gap: 5 }}>
      <View style={kitStyles.row}>
        <Text style={{ color: t.text, flex: 1, fontSize: 13.5 }} numberOfLines={2}>
          {label}
        </Text>
        <Text style={{ color, fontWeight: '700', fontSize: 13.5 }}>{pct}%</Text>
      </View>
      <View style={[s.track, { backgroundColor: t.sunken }]}>
        <View style={[s.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      {footer ? <Text style={ops.muted}>{footer}</Text> : null}
    </View>
  );
}

function Status({ v }: { v?: any }) {
  const t = useTheme();
  const ops = useOpsStyles();
  if (!v) return null;
  const when = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  if (v.error && v.stale) {
    return (
      <Text style={{ color: t.warn, fontSize: 12.5 }}>
        {v.fetchedAt ? `Dado antigo (${when(v.fetchedAt)}). ` : 'Dado antigo. '}Erro: {v.error}
      </Text>
    );
  }
  if (v.error) return <Text style={{ color: t.danger, fontSize: 12.5 }}>{v.error}</Text>;
  if (v.fetchedAt) return <Text style={ops.muted}>Atualizado {when(v.fetchedAt)}</Text>;
  return null;
}

function Block({
  id,
  title,
  badge,
  limited,
  children,
}: {
  id: string;
  title: string;
  badge?: React.ReactNode;
  limited?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={[s.block, { borderTopColor: t.sep }]}>
      <View style={kitStyles.row}>
        <ProvIcon id={id} size={16} />
        <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 14.5 }}>{title}</Text>
        {limited ? (
          <Badge kind="err" small>
            limite atingido
          </Badge>
        ) : null}
        {badge}
      </View>
      {children}
    </View>
  );
}

function fmtBal(bal: any): string {
  if (!bal) return '—';
  const n = Number(bal.totalBalance);
  const cur = bal.currency || 'USD';
  return Number.isFinite(n) ? (cur === 'USD' ? `$${n.toFixed(2)}` : `${n.toFixed(2)} ${cur}`) : '—';
}

export default function LimitsCard({ providers }: { providers: any }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const use = useLoad(() => provApi.usage(), [], 60000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const x = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(x);
  }, []);
  const d = use.data;
  const lim = (id: string) => (d ? getProviderPickerLimit(d, id, providers, now) : null);
  const cp = d?.copilot;
  const oc = d?.opencode;
  const bal = d?.deepseekBalance;
  const sp = d?.spending;
  const showCp = Boolean(cp && (cp.installed !== false || cp.quotas?.length));
  const showOc = Boolean(oc && (oc.installed !== false || oc.rateLimited || oc.partialRateLimited));
  return (
    <Card title="Cotas e limites" icon="speedometer-outline">
      <ErrorLine error={use.error} onRetry={() => use.reload()} />
      {use.loading && !d ? <Skeleton rows={3} height={40} /> : null}
      {d ? (
        <View>
          {d.claude ? (
            <Block id="claude" title="Claude" limited={Boolean(lim('claude'))}>
              {(Array.isArray(d.claude.limits) ? d.claude.limits : []).map((l: any) => (
                <Meter key={l.kind} label={CLAUDE_KIND[l.kind] || l.label || l.kind} percent={l.percent} resetsAt={l.resetsAt} now={now} />
              ))}
              {d.claude.extra && Number(d.claude.extra.limit) > 0 ? (
                <Meter
                  label="Crédito extra"
                  percent={(Number(d.claude.extra.used || 0) / Number(d.claude.extra.limit)) * 100}
                  sub={`${d.claude.extra.used ?? 0}/${d.claude.extra.limit}`}
                  now={now}
                />
              ) : null}
              {!(Array.isArray(d.claude.limits) && d.claude.limits.length) && !d.claude.error ? <Hint>Sem janelas de limite lidas.</Hint> : null}
              <Status v={d.claude} />
            </Block>
          ) : null}
          {d.antigravity ? (
            <Block id="antigravity" title="Antigravity" limited={Boolean(lim('antigravity'))}>
              {(Array.isArray(d.antigravity.groups) ? d.antigravity.groups : []).map((g: any) => (
                <Meter
                  key={String(g?.label || '') + String(g?.resetsAt || '')}
                  label={g.label}
                  percent={g.percent}
                  resetsAt={g.resetsAt}
                  sub={`${Array.isArray(g.models) ? g.models.length : 0} modelos`}
                  now={now}
                />
              ))}
              <Status v={d.antigravity} />
            </Block>
          ) : null}
          {showCp && cp ? (
            <Block
              id="copilot"
              title="GitHub Copilot"
              limited={Boolean(lim('copilot'))}
              badge={cp.planLabel || cp.plan ? <Badge small>{cp.planLabel || cp.plan}</Badge> : null}
            >
              {(Array.isArray(cp.quotas) ? cp.quotas : []).map((q: any) =>
                q.unlimited ? (
                  <View key={q.id || q.label} style={kitStyles.row}>
                    <Text style={{ color: t.text, flex: 1 }}>{q.label}</Text>
                    <Badge kind="ok" small>
                      Ilimitado
                    </Badge>
                  </View>
                ) : (
                  <Meter
                    key={q.id || q.label}
                    label={q.label}
                    percent={q.percent}
                    resetsAt={q.resetsAt || cp.resetsAt}
                    sub={q.entitlement > 0 ? `${q.used ?? 0}/${q.entitlement} créd.` : undefined}
                    now={now}
                  />
                ),
              )}
              <Status v={cp} />
            </Block>
          ) : null}
          {showOc && oc ? (
            <Block
              id="opencode"
              title="OpenCode"
              limited={Boolean(lim('opencode'))}
              badge={
                <Badge
                  kind={oc.rateLimited ? 'err' : oc.partialRateLimited || oc.limitedModels?.length ? 'warn' : 'muted'}
                  small
                >
                  {oc.rateLimited
                    ? 'Limite atingido'
                    : oc.partialRateLimited || oc.limitedModels?.length
                      ? 'Limite parcial'
                      : oc.planLabel || (oc.plan === 'paid' ? 'Pago / API' : 'Gratuito')}
                </Badge>
              }
            >
              {oc.estimate?.percent != null ? (
                <Meter
                  label={oc.estimate.model || 'Estimativa'}
                  percent={oc.estimate.percent}
                  resetsAt={oc.estimate.freesAt}
                  sub={oc.estimate.limit ? `${oc.estimate.used}/${oc.estimate.limit}` : undefined}
                  now={now}
                />
              ) : null}
              {oc.limitedModels?.length ? <Hint>Modelos limitados: {oc.limitedModels.join(', ')}</Hint> : null}
              {oc.month?.runs > 0 ? (
                <Hint>{oc.month.runs} turnos no mês</Hint>
              ) : oc.month?.messages > 0 ? (
                <Hint>{oc.month.messages} passos no mês</Hint>
              ) : null}
              <Status v={oc} />
            </Block>
          ) : null}
          {bal?.ok ? (
            <Block id="deepseek" title="DeepSeek (saldo)" limited={bal.isAvailable === false}>
              <View style={kitStyles.row}>
                <Text style={{ color: t.text, fontSize: 18, fontWeight: '700', flex: 1 }}>{fmtBal(bal)}</Text>
                <Badge
                  kind={bal.isAvailable === false ? 'err' : Number(bal.totalBalance) < 0.25 ? 'warn' : 'ok'}
                  small
                >
                  {bal.isAvailable === false ? 'sem saldo' : 'disponível'}
                </Badge>
              </View>
              <Status v={bal} />
            </Block>
          ) : null}
          {sp ? (
            <View style={[s.spending, { borderTopColor: t.sep }]}>
              <View style={kitStyles.row}>
                <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>Orçamento do mês</Text>
                <Badge
                  kind={
                    sp.limitReached
                      ? 'err'
                      : sp.monthlyLimitUsd && sp.monthForecastUsd > sp.monthlyLimitUsd
                        ? 'warn'
                        : 'ok'
                  }
                  small
                >
                  {sp.limitReached ? 'teto atingido' : 'ok'}
                </Badge>
              </View>
              <Text style={ops.muted}>
                ${Number(sp.monthSpendUsd || 0).toFixed(2)} gasto · previsão ${Number(sp.monthForecastUsd || 0).toFixed(2)}
                {sp.monthlyLimitUsd ? ` · teto $${sp.monthlyLimitUsd}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  block: {
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  spending: {
    gap: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
