// Provedores: padrões globais, provedores instalados, cotas/limites, roteamento automático, canais e overrides por conversa.
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/constants/theme';
import { haptic } from '@/components/glass';
import { SectionHeader, SegmentedControl } from '@/components/ui';
import { provApi } from '@/lib/providers/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { ErrorLine, Page, Skeleton, ToastHost, useToast } from '@/components/ops/kit';
import { CredentialsCard, GlobalsCard, ProviderCard } from '@/components/providers/ProviderList';
import LimitsCard from '@/components/providers/LimitsCard';
import AutoRoutingCard from '@/components/providers/AutoRoutingCard';
import { ProactivityCard, RouterGuestsCard } from '@/components/providers/AutomationCards';
import { ChannelsCard, ShortcutsCard } from '@/components/providers/ChannelCards';
import ChatOverrides from '@/components/providers/ChatOverrides';

type TabId = 'prov' | 'auto' | 'canais' | 'chats';

const TABS: { value: TabId; label: string }[] = [
  { value: 'prov', label: 'Provedores' },
  { value: 'auto', label: 'Automação' },
  { value: 'canais', label: 'Canais' },
  { value: 'chats', label: 'Conversas' },
];
const TAB_KEY = 'prov.tab';

export default function ProvidersScreen() {
  return (
    <ToastHost>
      <Inner />
    </ToastHost>
  );
}

function Inner() {
  const t = useTheme();
  const toast = useToast();
  const p = useLoad(() => provApi.providers(), []);
  const [busy, run] = useAction(toast);
  const [tab, setTab] = useState<TabId>('prov');
  const [rev, setRev] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(TAB_KEY)
      .then((v) => {
        if (v && TABS.some((item) => item.value === v)) setTab(v as TabId);
      })
      .catch(() => {});
  }, []);

  const pick = (id: TabId) => {
    setTab(id);
    AsyncStorage.setItem(TAB_KEY, id).catch(() => {});
  };

  const data = p.data;
  const setDefault = (id: string) => {
    haptic.medium();
    return run('def' + id, () => provApi.settings({ defaultProvider: id }), 'Padrão atualizado').then((res) => {
      if (res !== undefined) haptic.success();
      p.reload();
    });
  };
  const refresh = () => {
    haptic.light();
    setRev((r) => r + 1);
    p.refresh();
  };

  return (
    <View style={[s.root, { backgroundColor: t.bg }]}>
      <View style={[s.segWrap, { borderBottomColor: t.border }]}>
        <SegmentedControl options={TABS} value={tab} onChange={pick} />
      </View>
      <Page onRefresh={refresh} refreshing={p.refreshing}>
        <ErrorLine error={p.error} onRetry={() => p.reload()} />
        {p.loading && !data ? <Skeleton rows={3} /> : null}
        {data ? (
          <React.Fragment key={rev}>
            {tab === 'prov' ? (
              <>
                <SectionHeader title="Configuração padrão" first />
                <GlobalsCard data={data} onChanged={() => p.reload()} />
                <SectionHeader title="Provedores instalados" />
                {(Array.isArray(data?.providers) ? data.providers : []).map((x: any) => (
                  <ProviderCard
                    key={x.id}
                    x={x}
                    isDefault={x.id === data.defaultProvider}
                    busy={busy === 'def' + x.id}
                    onSetDefault={() => setDefault(x.id)}
                  />
                ))}
                <SectionHeader title="Cotas e credenciais" />
                <LimitsCard providers={data} />
                <CredentialsCard />
              </>
            ) : null}
            {tab === 'auto' ? (
              <>
                <AutoRoutingCard />
                <ProactivityCard providers={data} />
                <RouterGuestsCard providers={data} />
              </>
            ) : null}
            {tab === 'canais' ? (
              <>
                <ChannelsCard />
                <ShortcutsCard />
              </>
            ) : null}
            {tab === 'chats' ? <ChatOverrides providers={data} /> : null}
          </React.Fragment>
        ) : null}
      </Page>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  segWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
