// Aba "Canais": PIN de segurança, notificações, WhatsApp (WAHA), Telegram, Discord, Slack e iOS Shortcuts.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { getBaseUrl } from '@/lib/api';
import { Badge, IconBtn, SmallBtn, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { useAction, useLoad } from '@/lib/ops/util';
import { SHORTCUT_EXAMPLES, provApi } from '@/lib/providers/api';
import { Accordion, Card, Divider, Field, Hint, Input, SaveRow, Toggle } from './form';

export function ChannelsCard() {
  const t = useTheme();
  const toast = useToast();
  const cfg = useLoad(() => provApi.getSettings(), []);
  const [busy, run] = useAction(toast);
  const [pin, setPin] = useState('');
  const [tg, setTg] = useState({ enabled: false, token: '', allowedUsers: '' });
  const [wa, setWa] = useState({ ownEnabled: false, url: '', session: '', apiKey: '' });
  const [dc, setDc] = useState({ enabled: false, token: '', allowedUsers: '', allowedChannels: '' });
  const [sl, setSl] = useState({ enabled: false, botToken: '', signingSecret: '', allowedUsers: '', allowedChannels: '' });

  useEffect(() => {
    const s = cfg.data;
    if (!s) return;
    if (s.telegram) setTg((c) => ({ ...c, enabled: Boolean(s.telegram.enabled), allowedUsers: s.telegram.allowedUsers || '' }));
    if (s.whatsapp) {
      setWa((c) => ({
        ...c,
        ownEnabled: Boolean(s.whatsapp.ownEnabled),
        url: s.whatsapp.url || '',
        session: s.whatsapp.ownSession || '',
      }));
    }
    if (s.discord) {
      setDc((c) => ({
        ...c,
        enabled: Boolean(s.discord.enabled),
        allowedUsers: s.discord.allowedUsers || '',
        allowedChannels: s.discord.allowedChannels || '',
      }));
    }
    if (s.slack) {
      setSl((c) => ({
        ...c,
        enabled: Boolean(s.slack.enabled),
        allowedUsers: s.slack.allowedUsers || '',
        allowedChannels: s.slack.allowedChannels || '',
      }));
    }
  }, [cfg.data]);

  const s = cfg.data || {};
  const done = (reset: () => void) => (res?: any) => {
    if (res !== undefined) haptic.success();
    reset();
    cfg.reload();
  };
  const savePin = (val: string) =>
    run('pin', () => provApi.settings({ securityPin: val }), val ? 'PIN de segurança salvo' : 'PIN removido').then(
      done(() => setPin('')),
    );
  const removePin = async () => {
    if (await confirmAsk('Remover PIN?', 'Ações críticas deixam de exigir PIN.', 'Remover')) savePin('');
  };
  const saveTg = () =>
    run(
      'tg',
      () =>
        provApi.settings({
          telegram: { enabled: tg.enabled, allowedUsers: tg.allowedUsers, ...(tg.token.trim() ? { token: tg.token.trim() } : {}) },
        }),
      'Telegram atualizado',
    ).then(done(() => setTg((c) => ({ ...c, token: '' }))));
  const saveWa = () =>
    run(
      'wa',
      () =>
        provApi.settings({
          whatsapp: {
            ownEnabled: wa.ownEnabled,
            url: wa.url.trim(),
            session: wa.session.trim(),
            ...(wa.apiKey.trim() ? { apiKey: wa.apiKey.trim() } : {}),
          },
        }),
      'WhatsApp atualizado',
    ).then(done(() => setWa((c) => ({ ...c, apiKey: '' }))));
  const saveDc = () =>
    run(
      'dc',
      () =>
        provApi.settings({
          discord: {
            enabled: dc.enabled,
            allowedUsers: dc.allowedUsers,
            allowedChannels: dc.allowedChannels,
            ...(dc.token.trim() ? { token: dc.token.trim() } : {}),
          },
        }),
      'Discord atualizado',
    ).then(done(() => setDc((c) => ({ ...c, token: '' }))));
  const saveSl = () =>
    run(
      'sl',
      () =>
        provApi.settings({
          slack: {
            enabled: sl.enabled,
            allowedUsers: sl.allowedUsers,
            allowedChannels: sl.allowedChannels,
            ...(sl.botToken.trim() ? { botToken: sl.botToken.trim() } : {}),
            ...(sl.signingSecret.trim() ? { signingSecret: sl.signingSecret.trim() } : {}),
          },
        }),
      'Slack atualizado',
    ).then(done(() => setSl((c) => ({ ...c, botToken: '', signingSecret: '' }))));

  const waBadge = s.whatsapp?.sharedNumber
    ? 'Número compartilhado'
    : s.whatsapp?.ownEnabled
      ? 'Número próprio'
      : s.whatsapp?.configured
        ? 'Ativo'
        : 'Desligado';

  return (
    <Card title="Segurança (PIN), notificações & canais" icon="shield-checkmark-outline">
      <View style={kitStyles.wrap}>
        <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={14} color={t.muted} />
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5, flex: 1 }}>PIN para ações críticas</Text>
        <Badge kind={s.securityPinSet ? 'ok' : 'muted'} small>
          {s.securityPinSet ? 'Ativo' : 'Desativado'}
        </Badge>
      </View>
      <Input secure value={pin} onChangeText={setPin} placeholder="Novo PIN (4 a 32 caracteres)" />
      <View style={kitStyles.wrap}>
        <SmallBtn
          label="Definir PIN"
          icon="lock-closed-outline"
          variant="primary"
          busy={busy === 'pin'}
          disabled={busy === 'pin' || pin.trim().length < 4}
          onPress={() => savePin(pin.trim())}
        />
        {s.securityPinSet ? (
          <SmallBtn label="Remover" variant="danger" disabled={busy === 'pin'} onPress={removePin} />
        ) : null}
      </View>
      <Divider />
      <View style={kitStyles.wrap}>
        <NativeIcon sf="bell" fallback="notifications-outline" size={14} color={t.muted} />
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5, flex: 1 }}>
          Notificações globais (app e Web Push)
        </Text>
        <Badge small>Só no PWA</Badge>
      </View>
      <Hint>
        O Web Push é um recurso do navegador/PWA e é configurado no painel web. Este app nativo ainda não registra push;
        os avisos chegam pelos canais abaixo.
      </Hint>
      <Divider />

      <Accordion
        icon="phone-portrait-outline"
        title="Canal WhatsApp (WAHA)"
        badge={waBadge}
        badgeKind={s.whatsapp?.sharedNumber ? 'warn' : s.whatsapp?.configured ? 'ok' : 'muted'}
        defaultOpen={Boolean(s.whatsapp?.sharedNumber)}
      >
        {s.whatsapp?.sharedNumber ? (
          <Hint>
            Você está usando um número compartilhado apenas para conversar com seu assistente. Envios para terceiros ou
            grupos estão bloqueados. Para mandar mensagens a outras pessoas, conecte seu próprio WhatsApp (WAHA) abaixo e
            aponte o webhook para esta ponte.
          </Hint>
        ) : null}
        <Toggle
          value={wa.ownEnabled}
          onChange={(v) => setWa({ ...wa, ownEnabled: v })}
          title="Usar meu próprio WhatsApp (WAHA)"
          sub="Para enviar mensagens"
        />
        <Field label="WAHA URL">
          <Input value={wa.url} onChangeText={(v) => setWa({ ...wa, url: v })} placeholder="https://seu-waha.exemplo.com" />
        </Field>
        <Field label="Sessão WAHA">
          <Input value={wa.session} onChangeText={(v) => setWa({ ...wa, session: v })} placeholder="default" />
        </Field>
        <Field label="WAHA API Key">
          <Input
            secure
            value={wa.apiKey}
            onChangeText={(v) => setWa({ ...wa, apiKey: v })}
            placeholder={s.whatsapp?.hasApiKey ? '•••• salva (vazio mantém)' : 'X-Api-Key'}
          />
        </Field>
        <SaveRow label="Salvar WhatsApp" busy={busy === 'wa'} onPress={saveWa} />
      </Accordion>

      <Accordion
        icon="paper-plane-outline"
        title="Canal Telegram (polling)"
        badge={s.telegram?.running ? '@' + (s.telegram.botUsername || 'ativo') : 'Desligado'}
        badgeKind={s.telegram?.running ? 'ok' : 'muted'}
      >
        <Toggle
          value={tg.enabled}
          onChange={(v) => setTg({ ...tg, enabled: v })}
          title="Habilitar bot do Telegram"
          sub="Mesmos bots, memória e botões inline para aprovações"
        />
        <Field label="Bot Token (BotFather)">
          <Input
            secure
            value={tg.token}
            onChangeText={(v) => setTg({ ...tg, token: v })}
            placeholder={s.telegram?.hasToken ? '•••• salvo (vazio mantém)' : '123456:ABC...'}
          />
        </Field>
        <Field label="User IDs permitidos" hint="Separados por vírgula">
          <Input value={tg.allowedUsers} onChangeText={(v) => setTg({ ...tg, allowedUsers: v })} placeholder="123456789" />
        </Field>
        {s.telegram?.error ? <Text style={{ color: t.danger, fontSize: 12.5 }}>{s.telegram.error}</Text> : null}
        <SaveRow label="Salvar Telegram" busy={busy === 'tg'} onPress={saveTg} />
      </Accordion>

      <Accordion
        icon="logo-discord"
        title="Canal Discord (Gateway WS)"
        badge={s.discord?.running ? '@' + (s.discord.botUsername || 'online') : 'Desligado'}
        badgeKind={s.discord?.running ? 'ok' : 'muted'}
      >
        <Toggle
          value={dc.enabled}
          onChange={(v) => setDc({ ...dc, enabled: v })}
          title="Habilitar bot do Discord"
          sub="Com botões interativos para aprovações"
        />
        <Field label="Bot Token">
          <Input
            secure
            value={dc.token}
            onChangeText={(v) => setDc({ ...dc, token: v })}
            placeholder={s.discord?.hasToken ? '•••• salvo' : 'MT...'}
          />
        </Field>
        <Field label="User IDs permitidos">
          <Input
            value={dc.allowedUsers}
            onChangeText={(v) => setDc({ ...dc, allowedUsers: v })}
            placeholder="IDs separados por vírgula"
          />
        </Field>
        <Field label="Channel IDs (opcional)">
          <Input
            value={dc.allowedChannels}
            onChangeText={(v) => setDc({ ...dc, allowedChannels: v })}
            placeholder="DMs sempre aceitas se user permitido"
          />
        </Field>
        <SaveRow label="Salvar Discord" busy={busy === 'dc'} onPress={saveDc} />
      </Accordion>

      <Accordion
        icon="logo-slack"
        title="Canal Slack (Events API + Block Kit)"
        badge={s.slack?.enabled ? 'Ativo' : 'Desligado'}
        badgeKind={s.slack?.enabled ? 'ok' : 'muted'}
      >
        <Toggle
          value={sl.enabled}
          onChange={(v) => setSl({ ...sl, enabled: v })}
          title="Habilitar Slack"
          sub={`Events: ${getBaseUrl()}/slack/events`}
        />
        <Field label="Bot Token (xoxb-...)">
          <Input
            secure
            value={sl.botToken}
            onChangeText={(v) => setSl({ ...sl, botToken: v })}
            placeholder={s.slack?.hasToken ? '•••• salvo' : 'xoxb-...'}
          />
        </Field>
        <Field label="Signing Secret (HMAC)">
          <Input
            secure
            value={sl.signingSecret}
            onChangeText={(v) => setSl({ ...sl, signingSecret: v })}
            placeholder={s.slack?.hasSigningSecret ? '•••• salvo' : 'signing secret'}
          />
        </Field>
        <Field label="User IDs permitidos">
          <Input value={sl.allowedUsers} onChangeText={(v) => setSl({ ...sl, allowedUsers: v })} placeholder="U0123..." />
        </Field>
        <Field label="Channel IDs (opcional)">
          <Input
            value={sl.allowedChannels}
            onChangeText={(v) => setSl({ ...sl, allowedChannels: v })}
            placeholder="C0123..."
          />
        </Field>
        <SaveRow label="Salvar Slack" busy={busy === 'sl'} onPress={saveSl} />
      </Accordion>
    </Card>
  );
}

export function ShortcutsCard() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const sc = useLoad(() => provApi.shortcutConfig(), []);
  const [busy, run] = useAction(toast);
  const [newToken, setNewToken] = useState('');
  const endpointUrl = sc.data?.endpointUrl || getBaseUrl() + '/api/shortcut';
  const copy = async (text: string, msg: string) => {
    await Clipboard.setStringAsync(text);
    haptic.success();
    toast(msg, 'ok');
  };
  const rotate = async () => {
    const r = await run('sctok', () => provApi.rotateShortcutToken(), 'Novo token gerado (copie agora!)');
    if (r?.token) {
      haptic.success();
      setNewToken(r.token);
      sc.reload();
    }
  };
  const revoke = async () => {
    if (!(await confirmAsk('Revogar token?', 'Os atalhos do iPhone que usam este token deixam de funcionar.', 'Revogar'))) {
      return;
    }
    run('scdel', () => provApi.revokeShortcutToken(), 'Token revogado').then(() => {
      setNewToken('');
      sc.reload();
    });
  };
  return (
    <Card title="iOS Shortcuts · Share Sheet · Siri" icon="phone-portrait-outline">
      <View style={kitStyles.wrap}>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5, flex: 1 }}>Endpoint pessoal autenticado</Text>
        <Badge kind={sc.data?.configured ? 'ok' : 'muted'} small>
          {sc.data?.configured ? 'Token ativo' : 'Não configurado'}
        </Badge>
      </View>
      <View style={kitStyles.row}>
        <Text style={{ color: t.text, fontFamily: mono, fontSize: 12, flex: 1 }} numberOfLines={2}>
          {endpointUrl}
        </Text>
        <IconBtn
          icon="copy-outline"
          sf="doc.on.doc"
          label="Copiar URL"
          size={18}
          onPress={() => copy(endpointUrl, 'URL copiada')}
        />
      </View>
      <View style={kitStyles.wrap}>
        <SmallBtn
          label={sc.data?.configured ? 'Gerar novo token' : 'Gerar token'}
          icon="key-outline"
          variant="primary"
          busy={busy === 'sctok'}
          onPress={rotate}
        />
        {sc.data?.configured ? (
          <SmallBtn label="Revogar" variant="danger" busy={busy === 'scdel'} onPress={revoke} />
        ) : null}
      </View>
      {newToken ? (
        <View style={[st.tokenBox, { borderColor: t.accent, backgroundColor: t.accent + '12' }]}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 13 }}>
            Token gerado (salve no app Atalhos do iPhone — não será mostrado novamente):
          </Text>
          <View style={kitStyles.row}>
            <Text selectable style={{ color: t.text, fontFamily: mono, fontSize: 12, flex: 1 }}>
              {newToken}
            </Text>
            <IconBtn
              icon="copy-outline"
              sf="doc.on.doc"
              label="Copiar token"
              size={18}
              onPress={() => copy(newToken, 'Token copiado')}
            />
          </View>
        </View>
      ) : null}
      <Hint>
        No app Atalhos (iOS): ação &quot;Obter Conteúdo do URL&quot; → método POST → cabeçalho Authorization: Bearer SEU_TOKEN →
        JSON:
      </Hint>
      <Text selectable style={ops.pre}>
        {SHORTCUT_EXAMPLES}
      </Text>
    </Card>
  );
}

const st = StyleSheet.create({
  tokenBox: {
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
});
