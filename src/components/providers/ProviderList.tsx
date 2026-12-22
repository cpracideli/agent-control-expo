// Aba "Provedores": padrões globais, cartões por provedor e credenciais do Claude (Coolify).
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { haptic } from '@/components/glass';
import { GlassPill } from '@/components/ui';
import {
  Badge,
  Chip,
  ErrorLine,
  IconBtn,
  Sheet,
  SmallBtn,
  confirmAsk,
  kitStyles,
  mono,
  useOpsStyles,
  useToast,
} from '@/components/ops/kit';
import { useAuth } from '@/lib/auth';
import { useAction, useLoad } from '@/lib/ops/util';
import { AUTH_KIND, CRED_KEYS, isSecret, provApi } from '@/lib/providers/api';
import ProvIcon from './ProvIcon';
import { Card, Field, Input, Select } from './form';

export function GlobalsCard({ data, onChanged }: { data: any; onChanged: () => void }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const provList = Array.isArray(data?.providers) ? data.providers : [];
  const claude = provList.find((x: any) => x.id === 'claude');
  const save = (b: any) =>
    run('settings', () => provApi.settings(b), 'Padrão atualizado').then((res) => {
      if (res !== undefined) haptic.success();
      onChanged();
    });
  return (
    <Card title="Padrões globais" icon="options-outline">
      <Field label="Provider padrão" hint="Usado por conversas que nunca escolheram um">
        <Select
          label="Provider padrão"
          value={data.defaultProvider}
          disabled={busy === 'settings'}
          onChange={(v) => save({ defaultProvider: v })}
          options={provList.map((x: any) => ({
            value: x.id,
            label: x.name + (x.installed ? '' : ' (não instalado)'),
            disabled: !x.installed,
          }))}
        />
      </Field>
      {claude ? (
        <>
          <Field
            label="Modelo Claude padrão"
            hint={claude.envModel ? `CLAUDE_MODEL do ambiente: ${claude.envModel}` : 'Sem CLAUDE_MODEL: usa o padrão da conta'}
          >
            <Select
              label="Modelo Claude padrão"
              disabled={busy === 'settings'}
              value={claude.defaultModel === claude.envModel ? '' : claude.defaultModel}
              onChange={(v) => save({ claudeModel: v })}
              options={[
                { value: '', label: claude.envModel || 'padrão da conta' },
                ...(Array.isArray(claude.models) ? claude.models : []).map((m: any) => ({ value: m.id, label: m.label })),
              ]}
            />
          </Field>
          <Field label="Esforço Claude padrão">
            <Select
              label="Esforço Claude padrão"
              disabled={busy === 'settings'}
              value={claude.defaultEffort === claude.envEffort ? '' : claude.defaultEffort}
              onChange={(v) => save({ claudeEffort: v })}
              options={[
                { value: '', label: claude.envEffort || 'padrão' },
                ...(Array.isArray(claude.efforts) ? claude.efforts : []).map((x: string) => ({ value: x, label: x })),
              ]}
            />
          </Field>
        </>
      ) : null}
    </Card>
  );
}

export function ProviderCard({
  x,
  isDefault,
  onSetDefault,
  busy,
}: {
  x: any;
  isDefault: boolean;
  onSetDefault: () => void;
  busy: boolean;
}) {
  const t = useTheme();
  return (
    <Card
      title={x.name}
      right={
        <View style={kitStyles.row}>
          {isDefault ? (
            <Badge kind="info" small>
              padrão
            </Badge>
          ) : null}
          <Badge kind={x.installed ? 'ok' : 'err'} small>
            {x.installed ? 'Instalado' : 'Não instalado'}
          </Badge>
        </View>
      }
    >
      <View style={[kitStyles.row, { marginTop: -4 }]}>
        <ProvIcon id={x.id} size={18} />
        <Text style={{ color: t.muted, fontSize: 12.5 }}>{x.id}</Text>
      </View>
      <KV k="Versão" v={<Text style={{ color: t.text, fontFamily: mono, fontSize: 13 }}>{x.version || '—'}</Text>} />
      {x.auth ? (
        <KV
          k="Autenticação"
          v={<Text style={{ color: t.text }}>{x.authKind ? AUTH_KIND[x.authKind] || x.authKind : x.auth}</Text>}
        />
      ) : null}
      {x.permissionMode ? (
        <KV k="Permissões" v={<Text style={{ color: t.text, fontFamily: mono, fontSize: 13 }}>{x.permissionMode}</Text>} />
      ) : null}
      {x.defaultModel ? (
        <KV k="Modelo padrão" v={<Text style={{ color: t.text, fontFamily: mono, fontSize: 13 }}>{x.defaultModel}</Text>} />
      ) : null}
      {x.defaultEffort ? (
        <KV k="Esforço padrão" v={<Text style={{ color: t.text, fontFamily: mono, fontSize: 13 }}>{x.defaultEffort}</Text>} />
      ) : null}
      <View style={{ gap: 5 }}>
        <Text style={{ color: t.muted, fontSize: 12.5, fontWeight: '600' }}>Modelos</Text>
        {x.models?.length ? (
          <View style={kitStyles.wrap}>
            {x.models.map((m: any) => (
              <Chip key={m.id} label={m.label + (m.efforts?.length ? ' · ' + m.efforts.join('/') : '')} />
            ))}
          </View>
        ) : (
          <Text style={{ color: t.muted, fontSize: 13 }}>nenhum lido</Text>
        )}
      </View>
      {x.efforts?.length ? (
        <View style={{ gap: 5 }}>
          <Text style={{ color: t.muted, fontSize: 12.5, fontWeight: '600' }}>Esforços</Text>
          <View style={kitStyles.wrap}>
            {x.efforts.map((e: string) => (
              <Chip key={e} label={e} />
            ))}
          </View>
        </View>
      ) : null}
      {x.id === 'antigravity' && !x.installed ? (
        <Text style={{ color: t.muted, fontSize: 12.5 }}>
          Peça ao agente no chat: “instale o Antigravity CLI (agy)”.
        </Text>
      ) : null}
      {x.installed && !isDefault ? (
        <View style={{ alignItems: 'flex-start', marginTop: 2 }}>
          <GlassPill
            label={busy ? undefined : 'Definir como padrão'}
            icon={busy ? undefined : { sf: 'star.fill', fallback: 'star-outline', color: t.accent }}
            onPress={busy ? undefined : onSetDefault}
          >
            {busy ? <ActivityIndicator size="small" color={t.accent} /> : undefined}
          </GlassPill>
        </View>
      ) : null}
    </Card>
  );
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
      <Text style={{ color: t.muted, fontSize: 12.5, width: 100 }}>{k}</Text>
      <View style={{ flex: 1 }}>{v}</View>
    </View>
  );
}

export function CredentialsCard() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const { coolify } = useAuth();
  const envs = useLoad(coolify ? () => provApi.envs() : null, [coolify]);
  const [edit, setEdit] = useState<any>(null);
  const [val, setVal] = useState('');
  const [busy, run] = useAction(toast);
  const envList = Array.isArray(envs.data) ? envs.data : [];
  const envsReady = coolify && !envs.loading && !envs.error && Array.isArray(envs.data);
  const byKey: Record<string, any> = Object.fromEntries(envList.map((e: any) => [e.key, e]));
  const save = async () => {
    if (!envsReady || !edit) return;
    const r = await run(
      'save',
      () => (byKey[edit.key] ? provApi.setEnv(edit.key, val) : provApi.addEnv(edit.key, val)),
      'Salvo. Reinicie o agente para aplicar.',
    );
    if (r !== undefined) {
      haptic.success();
      setEdit(null);
      envs.reload();
    }
  };
  const restart = async () => {
    if (!coolify) return;
    if (!(await confirmAsk('Reiniciar agente?', 'O agente fica indisponível por alguns instantes.', 'Reiniciar'))) return;
    haptic.warning();
    run('restart', () => provApi.restart(), 'Reinício solicitado');
  };
  if (!coolify) {
    return (
      <Card title="Credenciais e opções (Coolify)" icon="key-outline">
        <Text style={ops.muted}>
          Integração com Coolify não configurada neste servidor. Use o Cofre de Credenciais para gerenciar chaves.
        </Text>
      </Card>
    );
  }
  return (
    <Card
      title="Credenciais e opções (Coolify)"
      icon="key-outline"
      right={
        <GlassPill
          label={busy === 'restart' ? undefined : 'Reiniciar'}
          icon={busy === 'restart' ? undefined : { sf: 'arrow.clockwise', fallback: 'refresh', color: t.accent }}
          onPress={busy ? undefined : restart}
          style={{ minHeight: 32, paddingHorizontal: 11, paddingVertical: 5 }}
        >
          {busy === 'restart' ? <ActivityIndicator size="small" color={t.accent} /> : undefined}
        </GlassPill>
      }
    >
      <ErrorLine error={envs.error} onRetry={() => envs.reload()} />
      <View>
        {CRED_KEYS.map((k, idx) => {
          const e = byKey[k.key];
          return (
            <View
              key={k.key}
              style={[
                kitStyles.row,
                s.credRow,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.sep },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }}>{k.title}</Text>
                <Text style={{ color: t.muted, fontSize: 12, fontFamily: mono }}>{k.key}</Text>
                <Text style={ops.muted}>{k.hint}</Text>
              </View>
              <Badge kind={e?.value ? 'ok' : 'muted'} small>
                {e?.value ? (isSecret(k.key) ? 'definido' : String(e.value)) : 'vazio'}
              </Badge>
              <IconBtn
                icon="create-outline"
                label="Editar"
                disabled={!envsReady}
                onPress={() => {
                  setEdit(k);
                  setVal(isSecret(k.key) ? '' : e?.value || '');
                }}
              />
            </View>
          );
        })}
      </View>
      <Sheet visible={!!edit} title={edit?.title} onClose={() => setEdit(null)}>
        {edit ? (
          <View style={{ gap: 12 }}>
            <Field label={edit.key} hint={edit.hint}>
              <Input
                autoFocus
                secure={isSecret(edit.key)}
                value={val}
                onChangeText={setVal}
                placeholder={byKey[edit.key]?.value ? 'digite o novo valor' : ''}
              />
            </Field>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
              <SmallBtn label="Cancelar" onPress={() => setEdit(null)} />
              <SmallBtn
                label="Salvar"
                variant="primary"
                icon="save-outline"
                sf="checkmark.circle"
                onPress={save}
                disabled={!envsReady}
                busy={busy === 'save'}
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </Card>
  );
}

const s = StyleSheet.create({
  credRow: {
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
});
