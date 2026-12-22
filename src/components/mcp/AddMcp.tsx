// Folha "Adicionar servidor MCP" (presets, provider, transporte stdio/http/sse, escopo, env/headers).
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { theme } from '@/constants/theme';
import { mcpApi, PRESETS, parseKV, splitArgs, SUPPORTS_SSE } from '@/lib/mcp/api';
import { useAction } from '@/lib/ops/util';
import { Chip, Label, Sheet, SmallBtn, kitStyles, mono, useToast } from '@/components/ops/kit';

const NOTES: Record<string, string> = {
  antigravity: 'No Antigravity o painel roda "agy mcp add" com as variáveis e headers informados. O teste faz o handshake MCP com cada servidor.',
  copilot: 'No GitHub Copilot a configuração é salva em ~/.copilot/mcp-config.json (com as variáveis e headers informados). O teste faz o handshake MCP com cada servidor.',
  opencode: 'No OpenCode a configuração é salva na chave "mcp.servers" de ~/.config/opencode/opencode.json (preservando o restante do arquivo). O teste faz o handshake MCP com cada servidor.',
};

export default function AddMcp({ provider, meta, onClose, onDone }: { provider: string | null; meta: any; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [f, setF] = useState({ provider: provider || 'claude', scope: 'user', name: '', transport: 'stdio', command: '', args: '', url: '', env: '', headers: '' });
  const set = (k: string) => (v: string) => setF((c) => ({ ...c, [k]: v }));
  const isClaude = f.provider === 'claude';
  const canSse = SUPPORTS_SSE.has(f.provider);
  const providers = [
    { id: 'claude', label: 'Claude Code', ok: true },
    { id: 'antigravity', label: 'Antigravity', ok: meta?.antigravity?.installed !== false },
    ...(meta?.copilot !== undefined ? [{ id: 'copilot', label: 'GitHub Copilot', ok: meta.copilot?.installed !== false }] : []),
    ...(meta?.opencode !== undefined ? [{ id: 'opencode', label: 'OpenCode', ok: meta.opencode?.installed !== false }] : []),
  ];
  const valid = /^[A-Za-z0-9_.\-]+$/.test(f.name.trim()) && (f.transport === 'stdio' ? f.command.trim() : /^https?:\/\//i.test(f.url.trim()));

  const submit = async () => {
    const body: any = { provider: f.provider, name: f.name.trim(), transport: f.transport };
    if (isClaude) body.scope = f.scope;
    if (f.transport === 'stdio') Object.assign(body, { command: f.command.trim(), args: splitArgs(f.args), env: parseKV(f.env) });
    else Object.assign(body, { url: f.url.trim(), headers: parseKV(f.headers) });
    const r = await run('add', () => mcpApi.add(body), `MCP "${body.name}" adicionado. Vale a partir da próxima mensagem.`);
    if (r) { onDone(); onClose(); setF((c) => ({ ...c, name: '', command: '', args: '', url: '', env: '', headers: '' })); }
  };
  const input = (k: keyof typeof f, ph: string, opts: any = {}) => (
    <TextInput value={f[k]} onChangeText={set(k)} placeholder={ph} placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false}
      style={[kitStyles.input, opts.mono && { fontFamily: mono }, opts.multi && { minHeight: 70, textAlignVertical: 'top' }]} multiline={opts.multi} keyboardType={opts.url ? 'url' : 'default'} />
  );

  return (
    <Sheet visible={Boolean(provider)} full title="Adicionar servidor MCP" onClose={onClose}>
      <Label>Presets</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {PRESETS.map((p) => (
          <Chip key={p.name} label={p.label} onPress={() => setF((c) => ({ ...c, name: p.name, transport: p.transport, command: p.command || '', args: p.args || '', url: p.url || '', env: '', headers: p.headers || '' }))} />
        ))}
      </ScrollView>
      <Label>Provider</Label>
      <View style={kitStyles.wrap}>
        {providers.map((p) => <Chip key={p.id} label={p.label} on={f.provider === p.id} onPress={() => p.ok && set('provider')(p.id)} />)}
      </View>
      <Label>Nome</Label>
      {input('name', 'playwright', { mono: true })}
      <Label>Transporte</Label>
      <View style={kitStyles.wrap}>
        <Chip label="stdio (comando local)" on={f.transport === 'stdio'} onPress={() => set('transport')('stdio')} />
        <Chip label="HTTP" on={f.transport === 'http'} onPress={() => set('transport')('http')} />
        {canSse ? <Chip label="SSE" on={f.transport === 'sse'} onPress={() => set('transport')('sse')} /> : null}
      </View>
      {isClaude ? (
        <>
          <Label>Escopo</Label>
          <View style={kitStyles.wrap}>
            <Chip label="user" on={f.scope === 'user'} onPress={() => set('scope')('user')} />
            <Chip label="local (workspace)" on={f.scope === 'local'} onPress={() => set('scope')('local')} />
          </View>
          <Text style={kitStyles.muted}>user = todas as conversas</Text>
        </>
      ) : null}
      {f.transport === 'stdio' ? (
        <>
          <Label>Comando</Label>
          {input('command', 'npx', { mono: true })}
          <Label>Argumentos</Label>
          {input('args', '-y @scope/mcp --flag', { mono: true })}
          <Label>Variáveis de ambiente</Label>
          {input('env', 'CHAVE=valor', { mono: true, multi: true })}
          <Text style={kitStyles.muted}>Uma por linha: CHAVE=valor</Text>
        </>
      ) : (
        <>
          <Label>URL</Label>
          {input('url', 'https://…/mcp', { mono: true, url: true })}
          <Label>Headers</Label>
          {input('headers', 'Authorization=Bearer …', { mono: true, multi: true })}
          <Text style={kitStyles.muted}>Um por linha: Nome=valor (ex. Authorization=Bearer …)</Text>
        </>
      )}
      {NOTES[f.provider] ? <Text style={kitStyles.muted}>{NOTES[f.provider]}</Text> : null}
      <SmallBtn variant="primary" block icon="add" label={busy === 'add' ? 'Adicionando…' : 'Adicionar'} busy={busy === 'add'} disabled={!valid || busy === 'add'} onPress={submit} />
    </Sheet>
  );
}
