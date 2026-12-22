// Cofre dos Bots (credenciais AES-256-GCM): listar, ver ficha, remover, salvar nova e importar CSV.
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '@/constants/theme';
import { vaultApi } from '@/lib/envs/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { NativeIcon, haptic } from '@/components/glass';
import { Button, Card, GlassPill, GroupedList, GroupedRow, Input, SectionHeader } from '@/components/ui';
import { Badge, Chip, Empty, ErrorLine, Label, Sheet, SmallBtn, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';

const KINDS: [string, string][] = [
  ['api_key', 'API Key'],
  ['token', 'Token'],
  ['login', 'Login / Senha (+ 2FA)'],
  ['command', 'Variável de comando'],
  ['other', 'Outro'],
];
const EMPTY = { name: '', label: '', value: '', username: '', domain: '', totpSecret: '', scope: 'global', kind: 'api_key', note: '' };

export default function VaultTab() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const sec = useLoad(() => vaultApi.secrets(), []);
  const bots = useLoad(() => vaultApi.bots(), []);
  const [form, setForm] = useState({ ...EMPTY });
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [busy, run] = useAction(toast);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((c) => ({ ...c, [k]: v }));
  const list = Array.isArray(sec.data) ? sec.data : [];

  const save = async () => {
    const r = await run('add', () => vaultApi.addSecret(form), 'Credencial salva no cofre');
    if (r) {
      haptic.success();
      setForm({ ...EMPTY });
      setOpen(false);
      sec.reload();
    }
  };
  const importCsv = async () => {
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/*', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (pick.canceled || !pick.assets?.[0]) return;
      const csv = await (await fetch(pick.assets[0].uri)).text();
      const r: any = await run('csv', () => vaultApi.importCsv(csv, form.scope || 'global'));
      if (r) {
        haptic.success();
        toast(`${r.count ?? 0} logins importados para o cofre criptografado`);
        sec.reload();
      }
    } catch (e: any) {
      toast(e?.message || 'Não foi possível ler o arquivo', 'err');
    }
  };
  const remove = async (sItem: any) => {
    if (!(await confirmAsk('Remover credencial?', `Remover a credencial "${sItem.name}" do cofre?`, 'Remover'))) return;
    const r = await run('d' + sItem.name, () => vaultApi.deleteSecret(sItem.name), 'Removido');
    if (r !== undefined) {
      haptic.success();
      setSelected(null);
      sec.reload();
    }
  };
  const badges = (sItem: any) => (
    <View style={kitStyles.wrap}>
      <Badge small>{sItem.hint}</Badge>
      <Badge kind="muted" small>{sItem.kind}</Badge>
      {sItem.hasTotp ? <Badge kind="ok" small>2FA/TOTP</Badge> : null}
      {sItem.scope && sItem.scope !== 'global' ? <Badge kind="muted" small>{sItem.scope}</Badge> : null}
    </View>
  );
  const field = (k: keyof typeof EMPTY, label: string, ph: string, o: { secure?: boolean; mono?: boolean } = {}) => (
    <>
      <Label>{label}</Label>
      <Input
        value={form[k]}
        onChangeText={set(k)}
        placeholder={ph}
        secureTextEntry={o.secure}
        autoCapitalize="none"
        autoCorrect={false}
        style={o.mono ? { fontFamily: mono } : undefined}
      />
    </>
  );

  return (
    <>
      <FlatList
        data={list}
        keyExtractor={(item) => item.name}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={st.listContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={sec.refreshing}
            onRefresh={() => sec.refresh()}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
        ListHeaderComponent={(
          <View style={st.header}>
            <SectionHeader
              title={`Cofre de credenciais (${list.length})`}
              first
              right={<Badge kind="ok" small>AES-256-GCM</Badge>}
            />
            <Card style={st.infoCard}>
              <Text style={ops.muted}>
                Segredos salvos em ~/.bridge/secrets.json (permissão 0600). Os bots nunca veem o valor bruto no histórico do chat e podem executar comandos com redação automática. Logins com domínio e 2FA (TOTP) podem ser preenchidos direto no Computador ao vivo sem o modelo ver a senha.
              </Text>
            </Card>
            <View style={kitStyles.wrap}>
              <GlassPill
                label="Nova credencial"
                icon={{ sf: 'plus', fallback: 'add' }}
                active
                onPress={() => setOpen(true)}
              />
              <SmallBtn
                icon="cloud-upload-outline"
                sf="square.and.arrow.up"
                label="Importar CSV"
                busy={busy === 'csv'}
                disabled={busy === 'csv'}
                onPress={importCsv}
              />
            </View>
            <ErrorLine error={sec.error} onRetry={() => sec.reload()} />
          </View>
        )}
        ListEmptyComponent={
          sec.data ? (
            <Empty
              icon="lock-closed-outline"
              tone="muted"
              title="Cofre vazio"
              text="Nenhuma credencial salva no cofre ainda."
            />
          ) : undefined
        }
        renderItem={({ item: sItem }) => {
          const meta = [sItem.domain, sItem.username, sItem.note, ago(sItem.updated)].filter(Boolean).join(' · ');
          return (
            <Pressable
              onPress={() => {
                haptic.selection();
                setSelected(sItem);
              }}
              style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
            >
              <Card style={st.itemCard}>
                <View style={kitStyles.row}>
                  <View style={[st.squircle, { backgroundColor: t.accent + '1c' }]}>
                    <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={15} color={t.accent} weight="semibold" />
                  </View>
                  <View style={st.itemHead}>
                    <Text style={[st.itemTitle, { color: t.text }]} numberOfLines={1}>
                      {sItem.label || sItem.name}
                    </Text>
                    <Text style={[ops.muted, { fontFamily: mono, fontSize: 12 }]} numberOfLines={1}>
                      {sItem.name}
                    </Text>
                  </View>
                  <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
                </View>
                {badges(sItem)}
                {meta ? <Text style={ops.muted} numberOfLines={2}>{meta}</Text> : null}
              </Card>
            </Pressable>
          );
        }}
      />

      <Sheet visible={Boolean(selected)} title={selected?.label || selected?.name} onClose={() => setSelected(null)}>
        {selected ? (
          <>
            {badges(selected)}
            <GroupedList noIcon>
              <GroupedRow title="Identificador" subtitle={selected.name} chevron={false} />
              {selected.domain ? <GroupedRow title="Domínio" subtitle={selected.domain} chevron={false} /> : null}
              {selected.username ? <GroupedRow title="Usuário" subtitle={selected.username} chevron={false} /> : null}
              {selected.note ? <GroupedRow title="Observação" subtitle={selected.note} chevron={false} /> : null}
              <GroupedRow title="Atualizado" value={ago(selected.updated)} chevron={false} />
            </GroupedList>
            <Button
              variant="danger"
              icon={{ sf: 'trash', fallback: 'trash-outline' }}
              label="Remover"
              busy={busy === 'd' + selected.name}
              disabled={busy === 'd' + selected.name}
              onPress={() => remove(selected)}
              style={{ marginTop: 6 }}
            />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={open} full title="Salvar credencial no cofre" onClose={() => setOpen(false)}>
        {field('name', 'Identificador', 'openai_api_key', { mono: true })}
        {field('label', 'Rótulo', 'Chave da API ou Login')}
        <Label>Tipo</Label>
        <View style={kitStyles.wrap}>
          {KINDS.map(([k, l]) => (
            <Chip key={k} label={l} on={form.kind === k} onPress={() => set('kind')(k)} />
          ))}
        </View>
        <Label>Escopo</Label>
        <BotPicker bots={Array.isArray(bots.data) ? bots.data : []} value={form.scope} onChange={set('scope')} label="Escopo" emptyLabel="Todos os bots" emptyValue="global" />
        {form.kind === 'login' ? (
          <>
            {field('domain', 'Domínio do site', 'https://exemplo.com')}
            <Text style={ops.muted}>Ex.: https://github.com (validado no preenchimento cego)</Text>
            {field('username', 'Usuário / E-mail', 'voce@dominio.com')}
            {field('totpSecret', 'Chave 2FA / TOTP (opcional)', 'otpauth://totp/... ou JBSWY3DP...', { secure: true })}
          </>
        ) : null}
        {field('value', form.kind === 'login' ? 'Senha' : 'Valor', '••••••••••••', { secure: true })}
        {field('note', 'Observação', 'Para que serve esta credencial')}
        <Button
          variant="primary"
          icon={{ sf: 'lock.fill', fallback: 'lock-closed-outline' }}
          label="Salvar no cofre"
          busy={busy === 'add'}
          disabled={busy === 'add' || !form.name.trim() || !form.value}
          onPress={save}
          style={{ marginTop: 6 }}
        />
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  listContent: { padding: 16, gap: 10, paddingBottom: 60 },
  header: { gap: 10, paddingBottom: 4 },
  infoCard: { padding: 14 },
  itemCard: { padding: 14, gap: 8 },
  squircle: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemHead: { flex: 1, minWidth: 0, gap: 1 },
  itemTitle: { fontSize: 15.5, fontWeight: '600', letterSpacing: -0.15 },
});
