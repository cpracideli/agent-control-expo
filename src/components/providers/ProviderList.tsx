// Aba "Provedores": padrões globais, cartões por provedor e credenciais do Claude (Coolify).
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { Badge, Chip, ErrorLine, IconBtn, Sheet, SmallBtn, kitStyles, mono, useToast, confirmAsk } from '@/components/ops/kit';
import { useAction, useLoad } from '@/lib/ops/util';
import { AUTH_KIND, CRED_KEYS, isSecret, provApi } from '@/lib/providers/api';
import ProvIcon from './ProvIcon';
import { Card, Field, Input, Select } from './form';

export function GlobalsCard({ data, onChanged }: { data: any; onChanged: () => void }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const claude = data.providers.find((x: any) => x.id === 'claude');
  const save = (b: any) => run('settings', () => provApi.settings(b), 'Padrão atualizado').then(() => onChanged());
  return (
    <Card title="Padrões globais" icon="options-outline">
      <Field label="Provider padrão" hint="Usado por conversas que nunca escolheram um">
        <Select label="Provider padrão" value={data.defaultProvider} disabled={busy === 'settings'} onChange={(v) => save({ defaultProvider: v })}
          options={data.providers.map((x: any) => ({ value: x.id, label: x.name + (x.installed ? '' : ' (não instalado)'), disabled: !x.installed }))} />
      </Field>
      {claude ? (
        <>
          <Field label="Modelo Claude padrão" hint={claude.envModel ? `CLAUDE_MODEL do ambiente: ${claude.envModel}` : 'Sem CLAUDE_MODEL: usa o padrão da conta'}>
            <Select label="Modelo Claude padrão" disabled={busy === 'settings'} value={claude.defaultModel === claude.envModel ? '' : claude.defaultModel}
              onChange={(v) => save({ claudeModel: v })}
              options={[{ value: '', label: claude.envModel || 'padrão da conta' }, ...claude.models.map((m: any) => ({ value: m.id, label: m.label }))]} />
          </Field>
          <Field label="Esforço Claude padrão">
            <Select label="Esforço Claude padrão" disabled={busy === 'settings'} value={claude.defaultEffort === claude.envEffort ? '' : claude.defaultEffort}
              onChange={(v) => save({ claudeEffort: v })}
              options={[{ value: '', label: claude.envEffort || 'padrão' }, ...claude.efforts.map((x: string) => ({ value: x, label: x }))]} />
          </Field>
        </>
      ) : null}
    </Card>
  );
}

export function ProviderCard({ x, isDefault, onSetDefault, busy }: { x: any; isDefault: boolean; onSetDefault: () => void; busy: boolean }) {
  return (
    <Card title={x.name} right={<View style={kitStyles.row}>{isDefault ? <Badge kind="info" small>padrão</Badge> : null}<Badge kind={x.installed ? 'ok' : 'err'} small>{x.installed ? 'Instalado' : 'Não instalado'}</Badge></View>}>
      <View style={[kitStyles.row, { marginTop: -4 }]}><ProvIcon id={x.id} size={18} /><Text style={{ color: theme.muted, fontSize: 12.5 }}>{x.id}</Text></View>
      <KV k="Versão" v={<Text style={{ color: theme.text, fontFamily: mono, fontSize: 13 }}>{x.version || '—'}</Text>} />
      {x.auth ? <KV k="Autenticação" v={<Text style={{ color: theme.text }}>{x.authKind ? (AUTH_KIND[x.authKind] || x.authKind) : x.auth}</Text>} /> : null}
      {x.permissionMode ? <KV k="Permissões" v={<Text style={{ color: theme.text, fontFamily: mono, fontSize: 13 }}>{x.permissionMode}</Text>} /> : null}
      {x.defaultModel ? <KV k="Modelo padrão" v={<Text style={{ color: theme.text, fontFamily: mono, fontSize: 13 }}>{x.defaultModel}</Text>} /> : null}
      {x.defaultEffort ? <KV k="Esforço padrão" v={<Text style={{ color: theme.text, fontFamily: mono, fontSize: 13 }}>{x.defaultEffort}</Text>} /> : null}
      <View style={{ gap: 4 }}>
        <Text style={{ color: theme.muted, fontSize: 12.5 }}>Modelos</Text>
        {x.models?.length ? (
          <View style={kitStyles.wrap}>
            {x.models.map((m: any) => <Chip key={m.id} label={m.label + (m.efforts?.length ? ' · ' + m.efforts.join('/') : '')} />)}
          </View>
        ) : <Text style={{ color: theme.muted }}>nenhum lido</Text>}
      </View>
      {x.efforts?.length ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5 }}>Esforços</Text>
          <View style={kitStyles.wrap}>{x.efforts.map((e: string) => <Chip key={e} label={e} />)}</View>
        </View>
      ) : null}
      {x.id === 'antigravity' && !x.installed ? <Text style={{ color: theme.muted, fontSize: 12.5 }}>Peça ao agente no chat: "instale o Antigravity CLI (agy)".</Text> : null}
      {x.installed && !isDefault ? <SmallBtn label="Definir como padrão" icon="star-outline" onPress={onSetDefault} busy={busy} /> : null}
    </Card>
  );
}

const KV = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
    <Text style={{ color: theme.muted, fontSize: 12.5, width: 100 }}>{k}</Text>
    <View style={{ flex: 1 }}>{v}</View>
  </View>
);

export function CredentialsCard() {
  const toast = useToast();
  const envs = useLoad(() => provApi.envs(), []);
  const [edit, setEdit] = useState<any>(null);
  const [val, setVal] = useState('');
  const [busy, run] = useAction(toast);
  const byKey: Record<string, any> = Object.fromEntries((envs.data || []).map((e: any) => [e.key, e]));
  const save = async () => {
    const r = await run('save', () => (byKey[edit.key] ? provApi.setEnv(edit.key, val) : provApi.addEnv(edit.key, val)), 'Salvo. Reinicie o agente para aplicar.');
    if (r !== undefined) { setEdit(null); envs.reload(); }
  };
  const restart = async () => {
    if (!(await confirmAsk('Reiniciar agente?', 'O agente fica indisponível por alguns instantes.', 'Reiniciar'))) return;
    run('restart', () => provApi.restart(), 'Reinício solicitado');
  };
  return (
    <Card title="Credenciais e opções (Coolify)" icon="key-outline" right={<SmallBtn label="Reiniciar" icon="refresh" onPress={restart} busy={busy === 'restart'} disabled={!!busy} />}>
      <ErrorLine error={envs.error} onRetry={() => envs.reload()} />
      {CRED_KEYS.map((k) => {
        const e = byKey[k.key];
        return (
          <View key={k.key} style={[kitStyles.row, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>{k.title}</Text>
              <Text style={{ color: theme.muted, fontSize: 12, fontFamily: mono }}>{k.key}</Text>
              <Text style={kitStyles.muted}>{k.hint}</Text>
            </View>
            <Badge kind={e?.value ? 'ok' : 'muted'} small>{e?.value ? (isSecret(k.key) ? 'definido' : String(e.value)) : 'vazio'}</Badge>
            <IconBtn icon="create-outline" label="Editar" onPress={() => { setEdit(k); setVal(isSecret(k.key) ? '' : (e?.value || '')); }} />
          </View>
        );
      })}
      <Sheet visible={!!edit} title={edit?.title} onClose={() => setEdit(null)}>
        {edit ? (
          <View style={{ gap: 10 }}>
            <Field label={edit.key} hint={edit.hint}>
              <Input autoFocus secure={isSecret(edit.key)} value={val} onChangeText={setVal} placeholder={byKey[edit.key]?.value ? 'digite o novo valor' : ''} />
            </Field>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
              <SmallBtn label="Cancelar" onPress={() => setEdit(null)} />
              <SmallBtn label="Salvar" variant="primary" icon="save-outline" onPress={save} busy={busy === 'save'} />
            </View>
          </View>
        ) : null}
      </Sheet>
    </Card>
  );
}
