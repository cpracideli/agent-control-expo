// Aba "Conversas": provedor/modelo/esforço por conversa do WhatsApp (mesmo efeito de /provider, /model e /effort).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { haptic } from '@/components/glass';
import { GlassPill } from '@/components/ui';
import { ErrorLine, IconBtn, Skeleton, confirmAsk, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import { useAction, useLoad } from '@/lib/ops/util';
import { provApi } from '@/lib/providers/api';
import ProvIcon from './ProvIcon';
import { Card, Hint, Select } from './form';

export default function ChatOverrides({ providers }: { providers: any }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const chats = useLoad(() => provApi.chats(), []);
  const [, run] = useAction(toast);
  const [more, setMore] = React.useState(false);
  const wa = (Array.isArray(chats.data) ? chats.data : []).filter((c: any) => c.kind === 'whatsapp');
  const provList = Array.isArray(providers?.providers) ? providers.providers : [];
  const vis = more ? wa : wa.slice(0, 20);
  const change = (id: string, b: any) =>
    run(id, () => provApi.patchChat(id, b), 'Atualizado').then((res) => {
      if (res !== undefined) haptic.success();
      chats.reload();
    });

  return (
    <Card title="Por conversa do WhatsApp" icon="phone-portrait-outline">
      <Hint>Mesmo efeito de /provider, /model e /effort</Hint>
      <ErrorLine error={chats.error} onRetry={() => chats.reload()} />
      {chats.loading && !chats.data ? <Skeleton rows={2} /> : null}
      {!wa.length && chats.data ? <Text style={ops.muted}>Nenhuma conversa do WhatsApp ainda.</Text> : null}
      {vis.map((c: any) => {
        const agy = c.provider === 'antigravity';
        const ds = c.provider === 'deepseek';
        const prov = provList.find((p: any) => p.id === c.provider) || provList[0];
        const provModels = Array.isArray(prov?.models) ? prov.models : [];
        const efforts: string[] = agy
          ? provModels.find((m: any) => m.id === c.agyModel)?.efforts || []
          : Array.isArray(prov?.efforts)
            ? prov.efforts
            : [];
        const sessId = agy ? c.agySession : ds ? c.dsSession || c.session : c.session;
        const curModel = agy ? c.agyModel : ds ? c.dsModel || c.model : c.model;
        return (
          <View key={c.id} style={[s.chatRow, { borderTopColor: t.sep }]}>
            <View style={kitStyles.row}>
              <ProvIcon id={c.provider} size={16} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>
                  {c.title}
                </Text>
                <Text style={ops.muted}>sessão {(sessId || '').slice(0, 8) || 'nenhuma'}</Text>
              </View>
              <IconBtn
                icon="refresh"
                label="Nova sessão"
                onPress={async () => {
                  if (await confirmAsk('Nova sessão?', c.title, 'Zerar', false)) change(c.id, { reset: true });
                }}
              />
            </View>
            <Select
              label="Provedor"
              value={c.providerSet ? c.provider : ''}
              onChange={(v) => change(c.id, { provider: v })}
              options={[
                { value: '', label: `padrão (${providers?.defaultProvider || 'claude'})` },
                ...provList.map((p: any) => ({ value: p.id, label: p.name })),
              ]}
            />
            <Select
              label="Modelo"
              value={curModel || ''}
              onChange={(v) => change(c.id, agy ? { agyModel: v, agyEffort: '' } : ds ? { model: v, dsModel: v } : { model: v })}
              options={[
                { value: '', label: 'modelo padrão' },
                ...provModels.map((m: any) => ({ value: m.id, label: m.label })),
              ]}
            />
            <Select
              label="Esforço"
              value={(agy ? c.agyEffort : c.effort) || ''}
              onChange={(v) => change(c.id, agy ? { agyEffort: v } : { effort: v })}
              options={[{ value: '', label: 'esforço padrão' }, ...efforts.map((e) => ({ value: e, label: e }))]}
            />
          </View>
        );
      })}
      {wa.length > 20 && !more ? (
        <View style={{ alignItems: 'center', paddingTop: 4 }}>
          <GlassPill
            label={`Ver mais (${wa.length - 20})`}
            icon={{ sf: 'chevron.down', fallback: 'chevron-down', color: t.accent }}
            onPress={() => setMore(true)}
          />
        </View>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  chatRow: {
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
