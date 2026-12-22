// Apps & Conectores OAuth (Composio). A chave é enviada ao cofre e nunca exibida de volta.
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { haptic } from '@/components/glass';
import { Input } from '@/components/ui';
import { mcpApi } from '@/lib/mcp/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, Label, Section, SmallBtn, mono, useOpsStyles, useToast } from '@/components/ops/kit';

export default function ConnectorsCard() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const conn = useLoad(() => mcpApi.connectors(), []);
  const [apiKey, setApiKey] = useState('');
  const [entityId, setEntityId] = useState('default');
  const loadedEntityId = conn.data?.composio?.entityId ? String(conn.data.composio.entityId) : '';
  const [prevLoadedEntityId, setPrevLoadedEntityId] = useState(loadedEntityId);
  if (loadedEntityId && loadedEntityId !== prevLoadedEntityId) {
    setPrevLoadedEntityId(loadedEntityId);
    setEntityId(loadedEntityId);
  }
  const [q, setQ] = useState('');
  const [apps, setApps] = useState<any>(null);
  const [busy, run] = useAction(toast);
  const c = conn.data?.composio;
  const oauths: any[] = conn.data?.oauthConnections || [];

  const setup = async () => {
    const r = await run(
      'setup',
      () => mcpApi.composioSetup({ apiKey: apiKey.trim(), entityId: entityId.trim() || 'default' }),
      'Composio salvo no cofre criptografado',
    );
    if (r) {
      haptic.success();
      setApiKey('');
      conn.reload();
    }
  };
  const loadApps = async () => {
    const r = await run('apps', () => mcpApi.composioApps(q.trim()));
    if (r) setApps(r);
  };
  const connectApp = async (slug: string) => {
    const r: any = await run('c-' + slug, () => mcpApi.composioConnect({ toolkit: slug }));
    const url = r?.redirect_url || r?.redirectUrl || r?.connectionStatus?.redirectUrl;
    if (url) {
      haptic.light();
      toast('Finalize a autorização OAuth no navegador');
      Linking.openURL(url).catch(() => toast('Não foi possível abrir o link', 'err'));
    } else if (r) {
      haptic.success();
      toast('Conexão iniciada');
    }
  };

  return (
    <Section
      sf="link"
      icon="link-outline"
      title="Apps & Conectores OAuth (Composio)"
      right={
        <Badge kind={c?.configured ? 'ok' : 'muted'} small>
          {c?.configured ? 'Composio ativo' : 'Não configurado'}
        </Badge>
      }
    >
      <Text style={ops.muted}>
        Conecte 225+ apps via OAuth em 1 clique usando Composio (Gmail, Calendar, Notion, Slack, GitHub, Linear, Drive…). A chave fica protegida no Cofre AES-256-GCM.
      </Text>
      <ErrorLine error={conn.error} onRetry={() => conn.reload()} />
      <Label>Composio API Key</Label>
      <Input
        value={apiKey}
        onChangeText={setApiKey}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={{ fontFamily: mono }}
        placeholder={c?.configured ? '•••• salva no cofre (vazio mantém)' : 'ak_...'}
      />
      <Label>Entity / User ID</Label>
      <Input
        value={entityId}
        onChangeText={setEntityId}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ fontFamily: mono }}
        placeholder="default"
      />
      <SmallBtn
        variant="primary"
        sf="key"
        icon="key-outline"
        label="Salvar Composio"
        busy={busy === 'setup'}
        disabled={busy === 'setup' || (!apiKey.trim() && !c?.configured)}
        onPress={setup}
      />

      {c?.configured ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          <Input
            value={q}
            onChangeText={setQ}
            onSubmitEditing={loadApps}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Buscar app (ex.: gmail, notion, slack, linear)…"
          />
          <SmallBtn
            sf="magnifyingglass"
            icon="search"
            label="Listar apps"
            busy={busy === 'apps'}
            disabled={busy === 'apps'}
            onPress={loadApps}
          />
          {(apps?.toolkits || []).slice(0, 12).map((tk: any) => {
            const slug = tk.slug || tk.key || tk.name;
            return (
              <View
                key={slug}
                style={[
                  styles.toolkitCard,
                  {
                    backgroundColor: t.cardAlt,
                    borderColor: t.border,
                  },
                ]}
              >
                <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{tk.name || slug}</Text>
                <Text style={ops.muted} numberOfLines={2}>
                  {tk.meta?.description || tk.description || slug}
                </Text>
                <SmallBtn
                  sf="arrow.up.right.square"
                  icon="open-outline"
                  label="Conectar OAuth"
                  block
                  busy={busy === 'c-' + slug}
                  disabled={busy === 'c-' + slug}
                  onPress={() => connectApp(slug)}
                />
              </View>
            );
          })}
        </View>
      ) : null}

      {oauths.length ? (
        <View style={{ gap: 6, marginTop: 6 }}>
          <Text style={[ops.muted, { fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3, fontSize: 11.5 }]}>
            Conexões OAuth no Cofre ({oauths.length})
          </Text>
          <View
            style={[
              styles.oauthBox,
              {
                backgroundColor: t.cardAlt,
                borderColor: t.border,
              },
            ]}
          >
            {oauths.map((item, idx) => (
              <View
                key={item.name}
                style={[
                  styles.oauthRow,
                  {
                    borderTopWidth: idx > 0 ? StyleSheet.hairlineWidth : 0,
                    borderColor: t.sep,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }}>{item.label}</Text>
                  <Text style={ops.muted}>{item.note}</Text>
                </View>
                <Badge kind="ok" small>
                  AES-GCM
                </Badge>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  toolkitCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  oauthBox: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  oauthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
  },
});
