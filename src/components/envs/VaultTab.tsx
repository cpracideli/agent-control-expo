// Cofre dos Bots (credenciais AES-256-GCM): listar, ver ficha, remover, salvar nova e importar CSV.
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { theme } from '@/constants/theme';
import { vaultApi } from '@/lib/envs/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, Label, Sheet, SmallBtn, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';

const KINDS: [string, string][] = [['api_key', 'API Key'], ['token', 'Token'], ['login', 'Login / Senha (+ 2FA)'], ['command', 'Variável de comando'], ['other', 'Outro']];
const EMPTY = { name: '', label: '', value: '', username: '', domain: '', totpSecret: '', scope: 'global', kind: 'api_key', note: '' };

export default function VaultTab() {
  const toast = useToast();
  const sec = useLoad(() => vaultApi.secrets(), []);
  const bots = useLoad(() => vaultApi.bots(), []);
  const [form, setForm] = useState({ ...EMPTY });
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [busy, run] = useAction(toast);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((c) => ({ ...c, [k]: v }));
  const list = sec.data || [];

  const save = async () => {
    const r = await run('add', () => vaultApi.addSecret(form), 'Credencial salva no cofre');
    if (r) { setForm({ ...EMPTY }); setOpen(false); sec.reload(); }
  };
  const importCsv = async () => {
    try {
      const pick = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/*', 'application/octet-stream'], copyToCacheDirectory: true });
      if (pick.canceled || !pick.assets?.[0]) return;
      const csv = await (await fetch(pick.assets[0].uri)).text();
      const r: any = await run('csv', () => vaultApi.importCsv(csv, form.scope || 'global'));
      if (r) { toast(`${r.count ?? 0} logins importados para o cofre criptografado`); sec.reload(); }
    } catch (e: any) { toast(e?.message || 'Não foi possível ler o arquivo', 'err'); }
  };
  const remove = async (s: any) => {
    if (!(await confirmAsk('Remover credencial?', `Remover a credencial "${s.name}" do cofre?`, 'Remover'))) return;
    const r = await run('d' + s.name, () => vaultApi.deleteSecret(s.name), 'Removido');
    if (r !== undefined) { setSelected(null); sec.reload(); }
  };
  const badges = (s: any) => (
    <View style={kitStyles.wrap}>
      <Badge small>{s.hint}</Badge><Badge kind="muted" small>{s.kind}</Badge>
      {s.hasTotp ? <Badge kind="ok" small>2FA/TOTP</Badge> : null}
      {s.scope && s.scope !== 'global' ? <Badge kind="muted" small>{s.scope}</Badge> : null}
    </View>
  );
  const field = (k: keyof typeof EMPTY, label: string, ph: string, o: any = {}) => (
    <>
      <Label>{label}</Label>
      <TextInput value={form[k]} onChangeText={set(k)} placeholder={ph} placeholderTextColor={theme.muted} secureTextEntry={o.secure} autoCapitalize="none" autoCorrect={false}
        style={[kitStyles.input, o.mono && { fontFamily: mono }]} />
    </>
  );

  return (
    <>
      <FlatList
        data={list}
        keyExtractor={(s) => s.name}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={sec.refreshing} onRefresh={() => sec.refresh()} tintColor={theme.accent} />}
        ListHeaderComponent={(
          <View style={{ gap: 8, paddingBottom: 4 }}>
            <View style={kitStyles.row}>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Cofre de credenciais ({list.length})</Text>
              <Badge kind="ok" small>AES-256-GCM</Badge>
            </View>
            <Text style={kitStyles.muted}>Segredos salvos em ~/.bridge/secrets.json (permissão 0600). Os bots nunca veem o valor bruto no histórico do chat e podem executar comandos com redação automática. Logins com domínio e 2FA (TOTP) podem ser preenchidos direto no Computador ao vivo sem o modelo ver a senha.</Text>
            <View style={kitStyles.row}>
              <SmallBtn variant="primary" icon="add" label="Nova credencial" onPress={() => setOpen(true)} />
              <SmallBtn icon="cloud-upload-outline" label="Importar CSV" busy={busy === 'csv'} disabled={busy === 'csv'} onPress={importCsv} />
            </View>
            <ErrorLine error={sec.error} onRetry={() => sec.reload()} />
          </View>
        )}
        ListEmptyComponent={sec.data ? <Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 20 }]}>Nenhuma credencial salva no cofre ainda.</Text> : undefined}
        renderItem={({ item: s }) => (
          <Pressable onPress={() => setSelected(s)} style={({ pressed }) => [kitStyles.card, pressed && { opacity: 0.75 }]}>
            <View style={kitStyles.row}>
              <Ionicons name="lock-closed-outline" size={16} color={theme.muted} />
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{s.label || s.name}</Text>
            </View>
            <Text style={[kitStyles.muted, { fontFamily: mono }]} numberOfLines={1}>{s.name}</Text>
            {badges(s)}
            <Text style={kitStyles.muted} numberOfLines={2}>{[s.domain, s.username, s.note, ago(s.updated)].filter(Boolean).join(' · ')}</Text>
          </Pressable>
        )}
      />

      <Sheet visible={Boolean(selected)} title={selected?.label || selected?.name} onClose={() => setSelected(null)}>
        {selected ? (
          <>
            <Text style={[kitStyles.muted, { fontFamily: mono }]}>{selected.name}</Text>
            {badges(selected)}
            {selected.domain ? <Text style={kitStyles.text}>Domínio: {selected.domain}</Text> : null}
            {selected.username ? <Text style={kitStyles.text}>Usuário: {selected.username}</Text> : null}
            {selected.note ? <Text style={kitStyles.muted}>{selected.note}</Text> : null}
            <Text style={kitStyles.muted}>Atualizado {ago(selected.updated)}</Text>
            <SmallBtn variant="danger" icon="trash-outline" label="Remover" busy={busy === 'd' + selected.name} disabled={busy === 'd' + selected.name} onPress={() => remove(selected)} />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={open} full title="Salvar credencial no cofre" onClose={() => setOpen(false)}>
        {field('name', 'Identificador', 'openai_api_key', { mono: true })}
        {field('label', 'Rótulo', 'Chave da API ou Login')}
        <Label>Tipo</Label>
        <View style={kitStyles.wrap}>{KINDS.map(([k, l]) => <Chip key={k} label={l} on={form.kind === k} onPress={() => set('kind')(k)} />)}</View>
        <Label>Escopo</Label>
        <BotPicker bots={bots.data || []} value={form.scope} onChange={set('scope')} label="Escopo" emptyLabel="Todos os bots" emptyValue="global" />
        {form.kind === 'login' ? (
          <>
            {field('domain', 'Domínio do site', 'https://exemplo.com')}
            <Text style={kitStyles.muted}>Ex.: https://github.com (validado no preenchimento cego)</Text>
            {field('username', 'Usuário / E-mail', 'voce@dominio.com')}
            {field('totpSecret', 'Chave 2FA / TOTP (opcional)', 'otpauth://totp/... ou JBSWY3DP...', { secure: true })}
          </>
        ) : null}
        {field('value', form.kind === 'login' ? 'Senha' : 'Valor', '••••••••••••', { secure: true })}
        {field('note', 'Observação', 'Para que serve esta credencial')}
        <SmallBtn variant="primary" block icon="lock-closed-outline" label="Salvar no cofre" busy={busy === 'add'} disabled={busy === 'add' || !form.name.trim() || !form.value} onPress={save} />
      </Sheet>
    </>
  );
}
