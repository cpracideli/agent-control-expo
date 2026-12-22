// Aba "Conversas": provedor/modelo/esforço por conversa do WhatsApp (mesmo efeito de /provider, /model e /effort).
import React from 'react';
import { Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import { ErrorLine, IconBtn, Skeleton, kitStyles, useToast, confirmAsk } from '@/components/ops/kit';
import { useAction, useLoad } from '@/lib/ops/util';
import { provApi } from '@/lib/providers/api';
import ProvIcon from './ProvIcon';
import { Card, Hint, Select } from './form';

export default function ChatOverrides({ providers }: { providers: any }) {
  const toast = useToast();
  const chats = useLoad(() => provApi.chats(), []);
  const [, run] = useAction(toast);
  const [more, setMore] = React.useState(false);
  const wa = (chats.data || []).filter((c: any) => c.kind === 'whatsapp');
  const vis = more ? wa : wa.slice(0, 20);
  const change = (id: string, b: any) => run(id, () => provApi.patchChat(id, b), 'Atualizado').then(() => chats.reload());
  return (
    <Card title="Por conversa do WhatsApp" icon="phone-portrait-outline">
      <Hint>Mesmo efeito de /provider, /model e /effort</Hint>
      <ErrorLine error={chats.error} onRetry={() => chats.reload()} />
      {chats.loading && !chats.data ? <Skeleton rows={2} /> : null}
      {!wa.length && chats.data ? <Text style={{ color: theme.muted }}>Nenhuma conversa do WhatsApp ainda.</Text> : null}
      {vis.map((c: any) => {
        const agy = c.provider === 'antigravity';
        const ds = c.provider === 'deepseek';
        const prov = providers.providers.find((p: any) => p.id === c.provider) || providers.providers[0];
        const efforts: string[] = agy ? (prov?.models.find((m: any) => m.id === c.agyModel)?.efforts || []) : (prov?.efforts || []);
        const sessId = agy ? c.agySession : (ds ? (c.dsSession || c.session) : c.session);
        const curModel = agy ? c.agyModel : (ds ? (c.dsModel || c.model) : c.model);
        return (
          <View key={c.id} style={{ gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
            <View style={kitStyles.row}>
              <ProvIcon id={c.provider} size={16} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={1}>{c.title}</Text>
                <Text style={kitStyles.muted}>sessão {(sessId || '').slice(0, 8) || 'nenhuma'}</Text>
              </View>
              <IconBtn icon="refresh" label="Nova sessão" onPress={async () => { if (await confirmAsk('Nova sessão?', c.title, 'Zerar', false)) change(c.id, { reset: true }); }} />
            </View>
            <Select label="Provedor" value={c.providerSet ? c.provider : ''} onChange={(v) => change(c.id, { provider: v })}
              options={[{ value: '', label: `padrão (${providers.defaultProvider})` }, ...providers.providers.map((p: any) => ({ value: p.id, label: p.name }))]} />
            <Select label="Modelo" value={curModel || ''}
              onChange={(v) => change(c.id, agy ? { agyModel: v, agyEffort: '' } : ds ? { model: v, dsModel: v } : { model: v })}
              options={[{ value: '', label: 'modelo padrão' }, ...(prov?.models || []).map((m: any) => ({ value: m.id, label: m.label }))]} />
            <Select label="Esforço" value={(agy ? c.agyEffort : c.effort) || ''} onChange={(v) => change(c.id, agy ? { agyEffort: v } : { effort: v })}
              options={[{ value: '', label: 'esforço padrão' }, ...efforts.map((e) => ({ value: e, label: e }))]} />
          </View>
        );
      })}
      {wa.length > 20 && !more ? <Text onPress={() => setMore(true)} style={{ color: theme.accent, fontWeight: '700' }}>Ver mais ({wa.length - 20})</Text> : null}
    </Card>
  );
}
