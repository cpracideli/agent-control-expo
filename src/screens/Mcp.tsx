// MCP: servidores do Claude Code, Antigravity, Copilot e OpenCode (listar, adicionar, remover, testar, ver JSON) + conectores Composio.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import { mcpApi, parseHealth, redactCfg } from '@/lib/mcp/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { ErrorLine, Page, Sheet, SmallBtn, Skeleton, ToastHost, confirmAsk, kitStyles, useToast } from '@/components/ops/kit';
import AddMcp from '@/components/mcp/AddMcp';
import ConnectorsCard from '@/components/mcp/ConnectorsCard';
import ProviderSection, { type McpRow } from '@/components/mcp/ProviderSection';

export default function McpScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const mcp = useLoad(() => mcpApi.mcp(), []);
  const [status, setStatus] = useState<string>('');
  const [provStatus, setProvStatus] = useState<Record<string, any>>({});
  const [adding, setAdding] = useState<string | null>(null);
  const [view, setView] = useState<{ n: string; cfg: any } | null>(null);
  const [busy, run] = useAction(toast);
  const d = mcp.data;

  const check = async () => { const r = await run('status', () => mcpApi.status()); setStatus(r ? (r as any).output || '' : ''); };
  const checkProvider = async (prov: string) => {
    const r = await run(prov + '-status', () => mcpApi.status(prov));
    setProvStatus((cur) => ({ ...cur, [prov]: r || null }));
  };
  const remove = async (provider: string, key: string, name: string, scope?: string) => {
    if (!(await confirmAsk('Remover MCP?', `Remover o MCP "${name}"?`, 'Remover'))) return;
    const r = await run('rm-' + key + '-' + name, () => mcpApi.remove(provider, name, scope), 'Removido');
    if (r) mcp.reload();
  };

  const health = parseHealth(status);
  const c = d?.claude;
  const claudeRows: McpRow[] = c ? ['user', 'local', 'project'].flatMap((scope) => Object.entries(c[scope] || {}).map(([n, cfg]) => ({ n, cfg, scope, removable: scope !== 'project', health: health[n] }))) : [];

  const provHealth = (prov: string, n: string) => {
    const r = provStatus[prov]?.servers?.[n];
    return r ? (r.disabled ? 'Disabled' : r.ok ? 'Connected' : String(r.status || '').replace(/^✗\s*/, '')) : undefined;
  };
  const extra = [
    { id: 'antigravity', title: 'Antigravity', data: d?.antigravity, missing: 'agy não está instalado no container.', empty: (x: any) => x?.list || '(agy mcp list não retornou nada)', pre: true, extraKey: null as string | null },
    d?.copilot !== undefined && { id: 'copilot', title: 'GitHub Copilot', data: d.copilot, missing: 'GitHub Copilot CLI (copilot) não está instalado no container.', empty: () => 'Nenhum servidor MCP configurado.', pre: false, extraKey: 'workspace' },
    d?.opencode !== undefined && { id: 'opencode', title: 'OpenCode', data: d.opencode, missing: 'OpenCode (opencode) não está instalado no container.', empty: () => 'Nenhum servidor MCP configurado.', pre: false, extraKey: 'project' },
  ].filter(Boolean) as any[];

  const rowsFor = (p: any): McpRow[] => {
    const list: McpRow[] = Object.entries(p.data?.servers || {}).map(([n, cfg]) => ({ n, cfg, scope: 'user', removable: true, health: provHealth(p.id, n) }));
    if (p.extraKey && p.data?.[p.extraKey]) {
      for (const [n, cfg] of Object.entries(p.data[p.extraKey])) if (!p.data?.servers?.[n]) list.push({ n, cfg, scope: p.extraKey, removable: false, health: provHealth(p.id, n) });
    }
    return list;
  };

  return (
    <Page onRefresh={mcp.refresh} refreshing={mcp.refreshing}>
      <View style={kitStyles.row}>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Servidores MCP</Text>
        <SmallBtn variant="primary" icon="add" label="Adicionar" onPress={() => setAdding('claude')} />
      </View>
      <ErrorLine error={mcp.error} onRetry={() => mcp.reload()} />
      {mcp.loading && !d ? <Skeleton rows={3} /> : null}

      {c ? (
        <ProviderSection title="Claude Code" rows={claudeRows} busy={busy} testing={busy === 'status'} showScope
          emptyText="Nenhum servidor MCP configurado." onTest={check} onAdd={() => setAdding('claude')}
          onView={(r) => setView({ n: r.n, cfg: r.cfg })} onRemove={(r) => remove('claude', 'Claude Code', r.n, r.scope)}
          statusOutput={status} statusSummary="Saída de claude mcp list" />
      ) : null}

      {extra.map((p) => {
        const dd = p.data;
        if (!dd) return null;
        return (
          <ProviderSection key={p.id} title={p.title} installed={Boolean(dd.installed)} missingText={p.missing} emptyText={p.empty(dd)} emptyIsPre={p.pre}
            rows={rowsFor(p)} busy={busy} testing={busy === p.id + '-status'}
            onTest={() => checkProvider(p.id)} onAdd={dd.installed ? () => setAdding(p.id) : undefined}
            onView={(r) => setView({ n: r.n, cfg: r.cfg })} onRemove={(r) => remove(p.id, p.title, r.n)}
            statusOutput={provStatus[p.id]?.output} statusSummary="Resultado do teste" config={dd.config} configPath={dd.configPath} />
        );
      })}

      <ConnectorsCard />
      <Text style={kitStyles.muted}>MCPs novos valem a partir da próxima mensagem (cada mensagem abre um processo novo do agente). Você também pode pedir no chat: &ldquo;instale o MCP do …&rdquo;.</Text>

      <AddMcp key={adding || "none"} provider={adding} meta={d} onClose={() => setAdding(null)} onDone={() => mcp.reload()} />
      <Sheet visible={Boolean(view)} title={view?.n} onClose={() => setView(null)}>
        <Text selectable style={kitStyles.pre}>{JSON.stringify(redactCfg(view?.cfg), null, 2)}</Text>
        <Text style={kitStyles.muted}>Valores de env e headers ficam ocultos.</Text>
      </Sheet>
    </Page>
  );
}
