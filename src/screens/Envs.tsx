// Variáveis / Deploy: variáveis do agente (Coolify) com aplicar/reiniciar e redeploy, mais o Cofre dos Bots.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { coolifyApi } from '@/lib/envs/api';
import { useAction, useLoad } from '@/lib/ops/util';
import { NativeIcon, haptic } from '@/components/glass';
import { Button, Card, GlassPill, Input, SectionHeader, SegmentedControl } from '@/components/ui';
import { Empty, ErrorLine, Label, Sheet, SmallBtn, Skeleton, ToastHost, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';
import EnvRow from '@/components/envs/EnvRow';
import VaultTab from '@/components/envs/VaultTab';

const TABS: { value: 'vault' | 'coolify'; label: string }[] = [
  { value: 'vault', label: 'Cofre dos Bots' },
  { value: 'coolify', label: 'Variáveis do agente' },
];

export default function EnvsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const t = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<'vault' | 'coolify'>('vault');
  return (
    <View style={[s.root, { backgroundColor: t.bg }]}>
      <View style={s.segWrap}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
      </View>
      {tab === 'vault' ? <VaultTab /> : <EnvList toast={toast} onGoVault={() => setTab('vault')} />}
    </View>
  );
}

function EnvList({ toast, onGoVault }: { toast: (t: string, k?: 'ok' | 'err') => void; onGoVault: () => void }) {
  const t = useTheme();
  const { coolify } = useAuth();
  const envs = useLoad(coolify ? () => coolifyApi.envs() : null, [coolify]);
  const [filter, setFilter] = useState('');
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  const [more, setMore] = useState(false);
  const [busy, run] = useAction(toast);

  const list = useMemo(
    () =>
      (Array.isArray(envs.data) ? envs.data : [])
        .filter((e) => String(e?.key || '').toLowerCase().includes(filter.toLowerCase()))
        .sort((a, b) => String(a?.key || '').localeCompare(String(b?.key || ''))),
    [envs.data, filter],
  );
  const vis = more ? list : list.slice(0, 30);

  if (!coolify) {
    return (
      <View style={s.listContent}>
        <Card>
          <Empty
            icon="server-outline"
            tone="muted"
            title="Coolify não configurado"
            text="As variáveis de ambiente e o deploy do container só ficam disponíveis quando a integração com o Coolify está configurada. Use o Cofre dos Bots para salvar chaves e segredos."
          >
            <SmallBtn variant="primary" icon="lock-closed-outline" label="Abrir Cofre dos Bots" onPress={onGoVault} />
          </Empty>
        </Card>
      </View>
    );
  }

  const applyRestart = async () => {
    if (!(await confirmAsk('Aplicar variáveis', 'Reiniciar o agente para aplicar as variáveis?', 'Reiniciar'))) return;
    const r = await run('r', () => coolifyApi.restart(), 'Reinício solicitado');
    if (r !== undefined) {
      haptic.success();
      setPending(false);
    }
  };
  const redeploy = async () => {
    if (!(await confirmAsk('Redeploy', 'Fazer um novo deploy do agente no Coolify? Tarefas em andamento serão interrompidas.', 'Deploy'))) return;
    const r = await run('dep', () => coolifyApi.deploy(), 'Deploy solicitado');
    if (r !== undefined) {
      haptic.success();
      setPending(false);
    }
  };
  const add = async () => {
    const key = k.trim();
    const r = await run('add', () => coolifyApi.addEnv(key, v), `${key} adicionada`);
    if (r !== undefined) {
      haptic.success();
      setK('');
      setV('');
      setAdding(false);
      setPending(true);
      envs.reload();
    }
  };
  const saved = () => {
    setPending(true);
    envs.reload();
  };

  return (
    <>
      <FlatList
        data={vis}
        keyExtractor={(e) => e.uuid || e.key}
        renderItem={({ item }) => <EnvRow e={item} onSaved={saved} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.listContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={envs.refreshing}
            onRefresh={() => envs.refresh()}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
        ListHeaderComponent={(
          <View style={s.header}>
            {pending ? (
              <Card style={[s.pendingCard, { backgroundColor: t.warn + '18', borderColor: t.warn + '55' }]}>
                <View style={kitStyles.row}>
                  <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={17} color={t.warn} />
                  <Text style={[s.pendingText, { color: t.text }]}>
                    Há alterações salvas que só valem após reiniciar o agente.
                  </Text>
                </View>
              </Card>
            ) : null}
            <SectionHeader title={`Variáveis do agente (${list.length})`} first />
            <View style={kitStyles.wrap}>
              <GlassPill
                label="Nova"
                icon={{ sf: 'plus', fallback: 'add' }}
                active
                onPress={() => setAdding(true)}
              />
              <SmallBtn
                variant="warn"
                icon="refresh"
                sf="arrow.clockwise"
                label="Aplicar (reiniciar)"
                busy={busy === 'r'}
                disabled={Boolean(busy)}
                onPress={applyRestart}
              />
              <SmallBtn
                icon="rocket-outline"
                sf="paperplane"
                label="Redeploy"
                busy={busy === 'dep'}
                disabled={Boolean(busy)}
                onPress={redeploy}
              />
            </View>
            <View style={[s.searchWrap, { backgroundColor: t.sunken }]}>
              <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
              <Input
                value={filter}
                onChangeText={setFilter}
                placeholder="Filtrar variáveis…"
                autoCapitalize="none"
                autoCorrect={false}
                style={s.searchInput}
              />
            </View>
            <ErrorLine error={envs.error} onRetry={() => envs.reload()} />
            {envs.loading && !envs.data ? <Skeleton rows={4} height={82} /> : null}
          </View>
        )}
        ListFooterComponent={
          list.length > 30 ? (
            <SmallBtn
              block
              label={more ? 'Mostrar menos' : `Ver todas (${list.length})`}
              onPress={() => setMore(!more)}
            />
          ) : undefined
        }
      />
      <Sheet visible={adding} title="Nova variável" onClose={() => setAdding(false)}>
        <Label>Chave</Label>
        <Input
          value={k}
          onChangeText={(x) => setK(x.toUpperCase())}
          placeholder="NOME_DA_VARIAVEL"
          autoCapitalize="characters"
          autoCorrect={false}
          style={{ fontFamily: mono }}
        />
        <Label>Valor</Label>
        <Input
          value={v}
          onChangeText={setV}
          placeholder="valor"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={{ fontFamily: mono }}
        />
        <Button
          variant="primary"
          icon={{ sf: 'plus', fallback: 'add' }}
          label="Adicionar"
          busy={busy === 'add'}
          disabled={!k.trim() || busy === 'add'}
          onPress={add}
          style={{ marginTop: 6 }}
        />
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  segWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  listContent: { padding: 16, gap: 10, paddingBottom: 60 },
  header: { gap: 10, paddingBottom: 4 },
  pendingCard: { padding: 12 },
  pendingText: { flex: 1, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 11,
  },
});
