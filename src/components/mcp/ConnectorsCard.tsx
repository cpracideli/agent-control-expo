// Apps & Conectores OAuth (Composio). A chave é enviada ao cofre e nunca exibida de volta.
import React, { useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';
import { theme } from '@/constants/theme';
import { mcpApi } from '@/lib/mcp/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, Label, Section, SmallBtn, kitStyles, mono, useToast } from '@/components/ops/kit';

export default function ConnectorsCard() {
  const toast = useToast();
  const conn = useLoad(() => mcpApi.connectors(), []);
  const [apiKey, setApiKey] = useState('');
  const [entityId, setEntityId] = useState('default');
  const [q, setQ] = useState('');
  const [apps, setApps] = useState<any>(null);
  const [busy, run] = useAction(toast);
  const c = conn.data?.composio;
  const oauths: any[] = conn.data?.oauthConnections || [];

  const setup = async () => {
    const r = await run('setup', () => mcpApi.composioSetup({ apiKey: apiKey.trim(), entityId: entityId.trim() || 'default' }), 'Composio salvo no cofre criptografado');
    if (r) { setApiKey(''); conn.reload(); }
  };
  const loadApps = async () => { const r = await run('apps', () => mcpApi.composioApps(q.trim())); if (r) setApps(r); };
  const connectApp = async (slug: string) => {
    const r: any = await run('c-' + slug, () => mcpApi.composioConnect({ toolkit: slug }));
    const url = r?.redirect_url || r?.redirectUrl || r?.connectionStatus?.redirectUrl;
    if (url) { toast('Finalize a autorização OAuth no navegador'); Linking.openURL(url).catch(() => toast('Não foi possível abrir o link', 'err')); }
    else if (r) toast('Conexão iniciada');
  };

  return (
    <Section icon="link-outline" title="Apps & Conectores OAuth (Composio)" right={<Badge kind={c?.configured ? 'ok' : 'muted'} small>{c?.configured ? 'Composio ativo' : 'Não configurado'}</Badge>}>
      <Text style={kitStyles.muted}>Conecte 225+ apps via OAuth em 1 clique usando Composio (Gmail, Calendar, Notion, Slack, GitHub, Linear, Drive…). A chave fica protegida no Cofre AES-256-GCM.</Text>
      <ErrorLine error={conn.error} onRetry={() => conn.reload()} />
      <Label>Composio API Key</Label>
      <TextInput value={apiKey} onChangeText={setApiKey} secureTextEntry autoCapitalize="none" autoCorrect={false} style={[kitStyles.input, { fontFamily: mono }]}
        placeholder={c?.configured ? '•••• salva no cofre (vazio mantém)' : 'ak_...'} placeholderTextColor={theme.muted} />
      <Label>Entity / User ID</Label>
      <TextInput value={entityId} onChangeText={setEntityId} autoCapitalize="none" autoCorrect={false} style={[kitStyles.input, { fontFamily: mono }]} placeholder="default" placeholderTextColor={theme.muted} />
      <SmallBtn variant="primary" icon="key-outline" label="Salvar Composio" busy={busy === 'setup'} disabled={busy === 'setup' || (!apiKey.trim() && !c?.configured)} onPress={setup} />

      {c?.configured ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={loadApps} returnKeyType="search" autoCapitalize="none" autoCorrect={false}
            placeholder="Buscar app (ex.: gmail, notion, slack, linear)…" placeholderTextColor={theme.muted} style={kitStyles.input} />
          <SmallBtn icon="search" label="Listar apps" busy={busy === 'apps'} disabled={busy === 'apps'} onPress={loadApps} />
          {(apps?.toolkits || []).slice(0, 12).map((tk: any) => {
            const slug = tk.slug || tk.key || tk.name;
            return (
              <View key={slug} style={[kitStyles.card, { backgroundColor: theme.cardAlt }]}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>{tk.name || slug}</Text>
                <Text style={kitStyles.muted} numberOfLines={2}>{tk.meta?.description || tk.description || slug}</Text>
                <SmallBtn icon="open-outline" label="Conectar OAuth" block busy={busy === 'c-' + slug} disabled={busy === 'c-' + slug} onPress={() => connectApp(slug)} />
              </View>
            );
          })}
        </View>
      ) : null}

      {oauths.length ? (
        <View style={{ gap: 6, marginTop: 6 }}>
          <Text style={[kitStyles.muted, { fontWeight: '700' }]}>Conexões OAuth no Cofre ({oauths.length})</Text>
          {oauths.map((s) => (
            <View key={s.name} style={[kitStyles.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>{s.label}</Text>
                <Text style={kitStyles.muted}>{s.note}</Text>
              </View>
              <Badge kind="ok" small>AES-GCM</Badge>
            </View>
          ))}
        </View>
      ) : null}
    </Section>
  );
}
