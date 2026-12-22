// Provedores: padrões globais, provedores instalados, cotas/limites, roteamento automático, canais e overrides por conversa.
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { theme } from '@/constants/theme';
import { provApi } from '@/lib/providers/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Chip, ErrorLine, Page, Skeleton, ToastHost, useToast } from '@/components/ops/kit';
import { CredentialsCard, GlobalsCard, ProviderCard } from '@/components/providers/ProviderList';
import LimitsCard from '@/components/providers/LimitsCard';
import AutoRoutingCard from '@/components/providers/AutoRoutingCard';
import { ProactivityCard, RouterGuestsCard } from '@/components/providers/AutomationCards';
import { ChannelsCard, ShortcutsCard } from '@/components/providers/ChannelCards';
import ChatOverrides from '@/components/providers/ChatOverrides';

const TABS: [string, string][] = [['prov', 'Provedores'], ['auto', 'Automação'], ['canais', 'Canais'], ['chats', 'Conversas']];
const TAB_KEY = 'prov.tab';

export default function ProvidersScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const p = useLoad(() => provApi.providers(), []);
  const [busy, run] = useAction(toast);
  const [tab, setTab] = useState('prov');
  const [rev, setRev] = useState(0);
  useEffect(() => { AsyncStorage.getItem(TAB_KEY).then((v) => { if (v && TABS.some((t) => t[0] === v)) setTab(v); }).catch(() => {}); }, []);
  const pick = (id: string) => { setTab(id); AsyncStorage.setItem(TAB_KEY, id).catch(() => {}); };
  const data = p.data;
  const setDefault = (id: string) => run('def' + id, () => provApi.settings({ defaultProvider: id }), 'Padrão atualizado').then(() => p.reload());
  const refresh = () => { setRev((r) => r + 1); p.refresh(); };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 8 }}>
          {TABS.map(([id, label]) => <Chip key={id} label={label} on={tab === id} onPress={() => pick(id)} />)}
        </ScrollView>
      </View>
      <Page onRefresh={refresh} refreshing={p.refreshing}>
        <ErrorLine error={p.error} onRetry={() => p.reload()} />
        {p.loading && !data ? <Skeleton rows={3} /> : null}
        {data ? (
          <React.Fragment key={rev}>
            {tab === 'prov' ? (
              <>
                <GlobalsCard data={data} onChanged={() => p.reload()} />
                {data.providers.map((x: any) => (
                  <ProviderCard key={x.id} x={x} isDefault={x.id === data.defaultProvider} busy={busy === 'def' + x.id} onSetDefault={() => setDefault(x.id)} />
                ))}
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
