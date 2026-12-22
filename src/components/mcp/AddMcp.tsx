// Folha "Adicionar servidor MCP" (presets, provider, transporte stdio/http/sse, escopo, env/headers).
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptic } from '@/components/glass';
import { Input, SegmentedControl } from '@/components/ui';
import { mcpApi, PRESETS, parseKV, splitArgs, SUPPORTS_SSE } from '@/lib/mcp/api';
import { useAction } from '@/lib/ops/util';
import { Chip, Label, Sheet, SmallBtn, mono, useOpsStyles, useToast } from '@/components/ops/kit';

const NOTES: Record<string, string> = {
  antigravity: 'No Antigravity o painel roda "agy mcp add" com as variáveis e headers informados. O teste faz o handshake MCP com cada servidor.',
  copilot: 'No GitHub Copilot a configuração é salva em ~/.copilot/mcp-config.json (com as variáveis e headers informados). O teste faz o handshake MCP com cada servidor.',
  opencode: 'No OpenCode a configuração é salva na chave "mcp.servers" de ~/.config/opencode/opencode.json (preservando o restante do arquivo). O teste faz o handshake MCP com cada servidor.',
};

const SCOPE_OPTIONS: { value: 'user' | 'local'; label: string }[] = [
  { value: 'user', label: 'user' },
  { value: 'local', label: 'local (workspace)' },
];

export default function AddMcp({
  provider,
  meta,
  onClose,
  onDone,
}: {
  provider: string | null;
  meta: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const ops = useOpsStyles();
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [f, setF] = useState({
    provider: provider || 'claude',
    scope: 'user',
    name: '',
    transport: 'stdio',
    command: '',
    args: '',
    url: '',
    env: '',
    headers: '',
  });
  const set = (k: string) => (v: string) => setF((c) => ({ ...c, [k]: v }));
  const isClaude = f.provider === 'claude';
  const canSse = SUPPORTS_SSE.has(f.provider);
  const providers = [
    { id: 'claude', label: 'Claude Code', ok: true },
    { id: 'antigravity', label: 'Antigravity', ok: meta?.antigravity?.installed !== false },
    ...(meta?.copilot !== undefined ? [{ id: 'copilot', label: 'GitHub Copilot', ok: meta.copilot?.installed !== false }] : []),
    ...(meta?.opencode !== undefined ? [{ id: 'opencode', label: 'OpenCode', ok: meta.opencode?.installed !== false }] : []),
  ];
  const transportOptions = useMemo(() => {
    const base: { value: 'stdio' | 'http' | 'sse'; label: string }[] = [
      { value: 'stdio', label: 'stdio' },
      { value: 'http', label: 'HTTP' },
    ];
    if (canSse) base.push({ value: 'sse', label: 'SSE' });
    return base;
  }, [canSse]);

  const valid =
    /^[A-Za-z0-9_.\-]+$/.test(f.name.trim()) &&
    (f.transport === 'stdio' ? f.command.trim() : /^https?:\/\//i.test(f.url.trim()));

  const submit = async () => {
    const body: any = { provider: f.provider, name: f.name.trim(), transport: f.transport };
    if (isClaude) body.scope = f.scope;
    if (f.transport === 'stdio') Object.assign(body, { command: f.command.trim(), args: splitArgs(f.args), env: parseKV(f.env) });
    else Object.assign(body, { url: f.url.trim(), headers: parseKV(f.headers) });
    const r = await run('add', () => mcpApi.add(body), `MCP "${body.name}" adicionado. Vale a partir da próxima mensagem.`);
    if (r) {
      haptic.success();
      onDone();
      onClose();
      setF((c) => ({ ...c, name: '', command: '', args: '', url: '', env: '', headers: '' }));
    }
  };

  const renderInput = (k: keyof typeof f, ph: string, opts: { mono?: boolean; multi?: boolean; url?: boolean } = {}) => (
    <Input
      value={f[k]}
      onChangeText={set(k)}
      placeholder={ph}
      autoCapitalize="none"
      autoCorrect={false}
      style={[opts.mono && { fontFamily: mono }, opts.multi && { minHeight: 74, textAlignVertical: 'top' }]}
      multiline={opts.multi}
      keyboardType={opts.url ? 'url' : 'default'}
    />
  );

  return (
    <Sheet visible={Boolean(provider)} full title="Adicionar servidor MCP" onClose={onClose}>
      <Label>Presets</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {PRESETS.map((p) => (
          <Chip
            key={p.name}
            label={p.label}
            onPress={() =>
              setF((c) => ({
                ...c,
                name: p.name,
                transport: p.transport,
                command: p.command || '',
                args: p.args || '',
                url: p.url || '',
                env: '',
                headers: p.headers || '',
              }))
            }
          />
        ))}
      </ScrollView>
      <Label>Provider</Label>
      <View style={styles.wrap}>
        {providers.map((p) => (
          <View key={p.id} style={p.ok ? undefined : { opacity: 0.42 }} pointerEvents={p.ok ? 'auto' : 'none'}>
            <Chip
              label={p.label}
              on={f.provider === p.id}
              onPress={
                p.ok
                  ? () =>
                      setF((c) => ({
                        ...c,
                        provider: p.id,
                        transport: c.transport === 'sse' && !SUPPORTS_SSE.has(p.id) ? 'http' : c.transport,
                      }))
                  : undefined
              }
            />
          </View>
        ))}
      </View>
      <Label>Nome</Label>
      {renderInput('name', 'playwright', { mono: true })}
      <Label>Transporte</Label>
      <SegmentedControl
        options={transportOptions}
        value={(f.transport as 'stdio' | 'http' | 'sse')}
        onChange={(val) => set('transport')(val)}
      />
      {isClaude ? (
        <>
          <Label>Escopo</Label>
          <SegmentedControl
            options={SCOPE_OPTIONS}
            value={(f.scope as 'user' | 'local')}
            onChange={(val) => set('scope')(val)}
          />
          <Text style={ops.muted}>user = todas as conversas</Text>
        </>
      ) : null}
      {f.transport === 'stdio' ? (
        <>
          <Label>Comando</Label>
          {renderInput('command', 'npx', { mono: true })}
          <Label>Argumentos</Label>
          {renderInput('args', '-y @scope/mcp --flag', { mono: true })}
          <Label>Variáveis de ambiente</Label>
          {renderInput('env', 'CHAVE=valor', { mono: true, multi: true })}
          <Text style={ops.muted}>Uma por linha: CHAVE=valor</Text>
        </>
      ) : (
        <>
          <Label>URL</Label>
          {renderInput('url', 'https://…/mcp', { mono: true, url: true })}
          <Label>Headers</Label>
          {renderInput('headers', 'Authorization=Bearer …', { mono: true, multi: true })}
          <Text style={ops.muted}>Um por linha: Nome=valor (ex. Authorization=Bearer …)</Text>
        </>
      )}
      {NOTES[f.provider] ? <Text style={ops.muted}>{NOTES[f.provider]}</Text> : null}
      <SmallBtn
        variant="primary"
        block
        sf="plus"
        icon="add"
        label={busy === 'add' ? 'Adicionando…' : 'Adicionar'}
        busy={busy === 'add'}
        disabled={!valid || busy === 'add'}
        onPress={submit}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
});
