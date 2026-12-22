// Variáveis / Deploy: variáveis do agente (Coolify) com aplicar/reiniciar e redeploy, mais o Cofre dos Bots.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { coolifyApi } from '@/lib/envs/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { Chip, ErrorLine, Sheet, SmallBtn, Skeleton, ToastHost, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';
import EnvRow from '@/components/envs/EnvRow';
import VaultTab from '@/components/envs/VaultTab';

export default function EnvsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const [tab, setTab] = useState<'vault' | 'coolify'>('vault');
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={[kitStyles.wrap, { padding: 14, paddingBottom: 0 }]}>
        <Chip label="Cofre dos Bots" icon="lock-closed-outline" on={tab === 'vault'} onPress={() => setTab('vault')} />
        <Chip label="Variáveis do agente" icon="key-outline" on={tab === 'coolify'} onPress={() => setTab('coolify')} />
      </View>
      {tab === 'vault' ? <VaultTab /> : <EnvList toast={toast} />}
    </View>
  );
}

function EnvList({ toast }: { toast: (t: string, k?: 'ok' | 'err') => void }) {
  const envs = useLoad(() => coolifyApi.envs(), []);
  const [filter, setFilter] = useState('');
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  const [more, setMore] = useState(false);
  const [busy, run] = useAction(toast);

  const list = useMemo(() => (envs.data || []).filter((e) => e.key.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => a.key.localeCompare(b.key)), [envs.data, filter]);
  const vis = more ? list : list.slice(0, 30);

  const applyRestart = async () => {
    if (!(await confirmAsk('Aplicar variáveis', 'Reiniciar o agente para aplicar as variáveis?', 'Reiniciar'))) return;
    const r = await run('r', () => coolifyApi.restart(), 'Reinício solicitado');
    if (r !== undefined) setPending(false);
  };
  const redeploy = async () => {
    if (!(await confirmAsk('Redeploy', 'Fazer um novo deploy do agente no Coolify? Tarefas em andamento serão interrompidas.', 'Deploy'))) return;
    const r = await run('dep', () => coolifyApi.deploy(), 'Deploy solicitado');
    if (r !== undefined) setPending(false);
  };
  const add = async () => {
    const key = k.trim();
    const r = await run('add', () => coolifyApi.addEnv(key, v), `${key} adicionada`);
    if (r !== undefined) { setK(''); setV(''); setAdding(false); setPending(true); envs.reload(); }
  };
  const saved = () => { setPending(true); envs.reload(); };

  return (
    <>
      <FlatList
        data={vis}
        keyExtractor={(e) => e.uuid + (e.value || '')}
        renderItem={({ item }) => <EnvRow e={item} onSaved={saved} />}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={envs.refreshing} onRefresh={() => envs.refresh()} tintColor={theme.accent} />}
        ListHeaderComponent={(
          <View style={{ gap: 10, paddingBottom: 4 }}>
            {pending ? (
              <View style={[kitStyles.row, { padding: 10, borderRadius: 12, backgroundColor: theme.warn + '1f', borderWidth: 1, borderColor: theme.warn + '55' }]}>
                <Ionicons name="warning-outline" size={16} color={theme.warn} />
                <Text style={{ color: theme.text, flex: 1, fontSize: 13 }}>Há alterações salvas que só valem após reiniciar o agente.</Text>
              </View>
            ) : null}
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>Variáveis do agente ({list.length})</Text>
            <View style={kitStyles.wrap}>
              <SmallBtn variant="primary" icon="add" label="Nova" onPress={() => setAdding(true)} />
              <SmallBtn variant="warn" icon="refresh" label="Aplicar (reiniciar)" busy={busy === 'r'} disabled={Boolean(busy)} onPress={applyRestart} />
              <SmallBtn icon="rocket-outline" label="Redeploy" busy={busy === 'dep'} disabled={Boolean(busy)} onPress={redeploy} />
            </View>
            <TextInput value={filter} onChangeText={setFilter} placeholder="Filtrar…" placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false} style={kitStyles.input} />
            <ErrorLine error={envs.error} onRetry={() => envs.reload()} />
            {envs.loading && !envs.data ? <Skeleton rows={4} height={70} /> : null}
          </View>
        )}
        ListFooterComponent={list.length > 30 ? <SmallBtn block label={more ? 'Mostrar menos' : `Ver todas (${list.length})`} onPress={() => setMore(!more)} /> : undefined}
      />
      <Sheet visible={adding} title="Nova variável" onClose={() => setAdding(false)}>
        <TextInput value={k} onChangeText={(x) => setK(x.toUpperCase())} placeholder="NOME_DA_VARIAVEL" placeholderTextColor={theme.muted} autoCapitalize="characters" autoCorrect={false} style={[kitStyles.input, { fontFamily: mono }]} />
        <TextInput value={v} onChangeText={setV} placeholder="valor" placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false} secureTextEntry style={[kitStyles.input, { fontFamily: mono }]} />
        <SmallBtn variant="primary" block icon="add" label="Adicionar" busy={busy === 'add'} disabled={!k.trim() || busy === 'add'} onPress={add} />
      </Sheet>
    </>
  );
}
