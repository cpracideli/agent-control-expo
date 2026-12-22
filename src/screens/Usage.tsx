// Consumo: limites dos planos agora, gasto do mês (previsão, por bot, por rotina, teto) e histórico por provedor.
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { SectionHeader, SegmentedControl } from '@/components/ui';
import { Badge, ErrorLine, Page, Section, Skeleton, ToastHost, useToast } from '@/components/ops/kit';
import { useLoad, usd } from '@/lib/ops/util';
import {
  usageApi,
  buildSeries,
  compact,
  fmtDec,
  metricValue,
  providerKey,
  providerRecord,
  providerUsageRows,
  usageMetrics,
} from '@/lib/usage/data';
import { PROVIDER_NAMES } from '@/lib/chat/prov';
import { ProvIcon } from '@/components/ProvIcon';
import { BarChart, LimitStatus, providerChartColor, useUsageStyles } from '@/components/usage/Charts';
import {
  AgyMeters,
  BudgetAlert,
  ClaudeMeters,
  CopilotBody,
  CsvButton,
  DeepseekBody,
  OpencodeBody,
  ProviderSummary,
  SpendingBody,
} from '@/components/usage/Cards';

const METRIC_OPTIONS: { value: 'tokens' | 'cost'; label: string }[] = [
  { value: 'tokens', label: 'Tokens' },
  { value: 'cost', label: 'Custo (USD)' },
];

const RANGE_OPTIONS: { value: 'day' | 'week'; label: string }[] = [
  { value: 'day', label: '14 dias' },
  { value: 'week', label: '8 semanas' },
];

export default function UsageScreen() {
  return (
    <ToastHost>
      <Inner />
    </ToastHost>
  );
}

function Inner() {
  const t = useTheme();
  const s = useUsageStyles();
  const toast = useToast();
  const u = useLoad(() => usageApi.usage(), [], 60000);
  const ps = useLoad(() => usageApi.providers(), [], 60000);
  const [range, setRange] = useState<'day' | 'week'>('day');
  const [metric, setMetric] = useState<'tokens' | 'cost'>('tokens');
  const d = u.data;
  const providers = useMemo(() => providerUsageRows(d, ps.data?.providers), [d, ps.data]);
  const series = useMemo(() => (d ? buildSeries(d, range, providers) : null), [d, range, providers]);

  const showDeepseek = Boolean(d?.deepseekBalance && d.deepseekBalance.ok);
  const showCopilot = Boolean(
    d?.copilot &&
      (d.copilot.installed !== false ||
        d.copilot.quotas?.length ||
        d.copilot.month?.tokens > 0 ||
        d.copilot.month?.credits > 0),
  );
  const showOpencode = Boolean(
    d?.opencode &&
      (d.opencode.installed !== false ||
        d.opencode.month?.tokens > 0 ||
        d.opencode.month?.runs > 0 ||
        d.opencode.month?.messages > 0 ||
        d.opencode.rateLimited ||
        d.opencode.partialRateLimited),
  );
  const dsAvail = d?.deepseekBalance?.isAvailable !== false;
  const cpBadge = d?.copilot?.planLabel || d?.copilot?.plan;
  const ocPartial = Boolean(
    !d?.opencode?.rateLimited && (d?.opencode?.partialRateLimited || d?.opencode?.limitedModels?.length > 0),
  );
  const ocBadge = d?.opencode?.rateLimited
    ? 'Limite gratuito atingido'
    : ocPartial
      ? `Limite parcial (${d.opencode.limitedModels?.length || 1})`
      : d?.opencode?.planLabel || (d?.opencode?.plan === 'paid' ? 'Pago / API' : 'Grátis');
  const ocKind = d?.opencode?.rateLimited ? 'err' : ocPartial ? 'warn' : 'muted';

  const note =
    d &&
    'Tokens = entrada + saída sem leituras de cache (cache é mostrado à parte). Claude, Copilot e OpenCode incluem execuções locais nesta máquina.' +
      (d.historySince?.antigravity
        ? ` Antigravity registrado desde ${new Date(d.historySince.antigravity).toLocaleDateString('pt-BR')}.`
        : ' O histórico do Antigravity começa a ser registrado a partir de agora.');

  const refresh = () => {
    u.refresh();
    ps.reload();
  };

  const charts =
    series &&
    providers.length > 0 &&
    providers.map((p, index) => {
      const key = providerKey(p.id);
      const estimatedCost = metric === 'cost' && (key === 'antigravity' || key === 'deepseek');
      const rows = series.map((e) => {
        let raw: any;
        if (range === 'day') {
          const generic = providerRecord(e.day?.providers, p.id);
          raw = usageMetrics(Object.keys(usageMetrics(generic)).length ? generic : e.day?.[key]);
        } else raw = e.values?.[key] || {};
        return { key: e.key, label: e.label, short: e.short, value: metricValue(raw, metric), raw };
      });
      const cost = (v: number) => `${estimatedCost ? '~' : ''}${usd(v)}`;
      const countLabel = (r: any) =>
        r.msgs != null && r.runs == null
          ? `${r.msgs} ${key === 'opencode' ? 'passos LLM' : 'respostas'}`
          : `${r.runs ?? 0} execuções`;
      const noUsdCost = metric === 'cost' && !p.costSupported && rows.every((r) => r.value == null);
      return (
        <BarChart
          key={key}
          title={p.name + (estimatedCost ? ' (estimado)' : '')}
          leading={<ProvIcon id={p.id} size={15} />}
          color={providerChartColor(t, key, index)}
          rows={rows}
          fmtMax={metric === 'cost' ? cost : undefined}
          render={(r) => {
            let txt = `${r.label} · ${metric === 'cost' ? cost(r.value as number) : compact(r.value) + ' tokens'}`;
            if (metric === 'tokens' && r.raw.cacheRead > 0) txt += ` (+${compact(r.raw.cacheRead)} cache)`;
            if (r.raw.runs != null || r.raw.msgs != null) txt += ' · ' + countLabel(r.raw);
            if (r.raw.credits > 0) txt += ` · ${fmtDec(r.raw.credits)} créd.`;
            return txt;
          }}
          empty={
            noUsdCost
              ? 'Cobrança por cota/créditos (sem custo direto em USD).'
              : 'Sem métricas disponíveis para este provider no período.'
          }
        />
      );
    });

  return (
    <Page onRefresh={refresh} refreshing={u.refreshing}>
      <ErrorLine error={u.error} onRetry={() => u.reload()} />
      <BudgetAlert sp={d?.spending} />

      <SectionHeader title="Limites e cotas" first />

      <Section
        leading={<ProvIcon id="claude" size={17} />}
        title="Claude"
        right={d?.claude?.plan ? <Badge>{String(d.claude.plan).toUpperCase()}</Badge> : undefined}
      >
        {d?.claude && <LimitStatus v={d.claude} />}
        {d ? <View style={{ gap: 12 }}><ClaudeMeters d={d} /></View> : !u.error && <Skeleton rows={2} height={40} />}
      </Section>

      <Section
        leading={<ProvIcon id="antigravity" size={17} />}
        title="Antigravity"
        right={d?.antigravity?.tier ? <Badge>{d.antigravity.tier}</Badge> : undefined}
      >
        {d?.antigravity && <LimitStatus v={d.antigravity} />}
        {d ? <View style={{ gap: 12 }}><AgyMeters d={d} /></View> : !u.error && <Skeleton rows={2} height={40} />}
      </Section>

      {showDeepseek && (
        <Section
          leading={<ProvIcon id="deepseek" size={17} />}
          title={PROVIDER_NAMES.deepseek}
          right={<Badge kind={dsAvail ? 'ok' : 'err'}>{dsAvail ? 'Disponível' : 'Sem saldo'}</Badge>}
        >
          <LimitStatus v={d.deepseekBalance} />
          <DeepseekBody ds={d.deepseekBalance} />
        </Section>
      )}

      {showCopilot && (
        <Section
          leading={<ProvIcon id="copilot" size={17} />}
          title="GitHub Copilot"
          right={cpBadge ? <Badge>{cpBadge}</Badge> : undefined}
        >
          <LimitStatus v={d.copilot} />
          <CopilotBody cp={d.copilot} />
        </Section>
      )}

      {showOpencode && (
        <Section
          leading={<ProvIcon id="opencode" size={17} />}
          title="OpenCode"
          right={<Badge kind={ocKind as any}>{ocBadge}</Badge>}
        >
          <OpencodeBody oc={d.opencode} />
        </Section>
      )}

      {d?.spending && (
        <>
          <SectionHeader title="Orçamento" />
          <Section
            sf="creditcard"
            icon="wallet-outline"
            title={`Gasto do mês (${d.spending.month})`}
            right={<CsvButton toast={toast} />}
          >
            <SpendingBody
              spending={d.spending}
              routineForecasts={d.routineForecasts}
              onSaved={() => u.reload()}
              toast={toast}
            />
          </Section>
        </>
      )}

      <SectionHeader title="Histórico" />

      <Section sf="chart.bar.xaxis" icon="bar-chart-outline" title="Histórico de tokens">
        <View style={{ gap: 8 }}>
          <SegmentedControl options={METRIC_OPTIONS} value={metric} onChange={setMetric} />
          <SegmentedControl options={RANGE_OPTIONS} value={range} onChange={setRange} />
        </View>
        {ps.error ? (
          <Text style={s.mut}>
            Não foi possível carregar os nomes dos providers; identificadores de uso ainda podem aparecer.
          </Text>
        ) : null}
        {d && <ProviderSummary providers={providers} />}
        {charts ? <View style={{ gap: 10 }}>{charts}</View> : null}
        {d && <Text style={s.mut}>{note}</Text>}
        {!d && !u.error && <Skeleton rows={3} height={60} />}
      </Section>
    </Page>
  );
}
